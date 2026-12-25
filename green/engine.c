/* Second engine: a harder world and two new controllers. Grown from choke/engine.c, which stays as it was examined.

   Traffic at one signal, or a few linked signals, second by second, and the controllers that compete on it.

   Units: seconds, metres, and PCU (one car; a two-wheeler counts as half, a bus as about two).
   A day runs from 06:00 to 23:00. A phase length always includes its 4 lost seconds (yellow, all red, slow start).

   Every controller sees the same arrivals: they come from their own random stream and never depend on the lights. */
#include <math.h>
#include <stdint.h>
#include <string.h>

enum { MJ = 3, MS = 10, MA = 5, MP = 8, HOURS = 17, DAY = 61200, CHECK = 900, CHECKS = 68 };
enum { POLICE, RETIMED, ACTUATED, DELAY, PRESSURE, GUARD, PILOT, LEARN };                      /* controllers */
enum { FINE, DARK, STUCK, ALL_DARK, CRASH, UNDERCOUNT, FESTIVAL, NO_LINK };       /* what breaks */

#define LOST 4.0
#define GREEN_MIN 8.0      /* shortest useful green */
#define JAM_M 250.0        /* the police log starts at about this queue */
#define SIGHT_M 400.0      /* cameras and map apps together see this much of a queue */
#define BLIND_CARE 1.25    /* without a camera, expect this much more than the daily pattern */
static _Thread_local double RED_MAX = 230;   /* nobody is kept longer; the signal box holds this */
#define SPACE 6.5          /* metres of one lane that a waiting PCU takes */

typedef struct {
    int32_t streams, approaches, phases, crossing;   /* crossing: bit set of pedestrian phases */
    int32_t approach[MS], serves[MS];                /* serves: bit set of phases that let this stream go */
    int32_t to_junction[MS], to_approach[MS];        /* where the stream leads, -1 when it leaves the picture */
    int32_t travel[MS];                              /* seconds to the next stop line */
    double to_share[MS];                             /* share of the stream that goes there */
    double flow[MS];                                 /* PCU per second at green */
    double lanes[MA], room_m[MA];                    /* room_m: length of the road behind the stop line */
    double police[HOURS][MP], retimed[HOURS][MP];
    double demand[HOURS][MS];                        /* the truth: mean arrivals from outside, PCU per second */
    double pattern[HOURS][MS];                       /* what earlier days taught the controller */
} Junction;

typedef struct {
    int32_t control, failure, fail_from, fail_to, fail_approach;
    int32_t use_pattern, use_live, use_links, use_fallback;
    double p1, p2, p3;                               /* the controller's own settings */
    double day_sd, slot_sd, incident, trim;          /* how much traffic varies; trim: share of cars that stay away */
    double sensor_sd;
    double flow_sd, rain, pocket;                    /* the harder world: unknown road strength, share of rainy days, turning cars that block the lane beside them */
    double second_eye;                               /* error of a second source (phone speeds) used when the camera is blind; 0: there is none */
    double ambulances, priority;                     /* ambulances an hour; 1: the signal makes way for them */
    double ask, ask_level, ask_hold;                 /* share of asked drivers who agree, load at which we ask, seconds they wait before leaving */
    double red_max; int32_t cap_all, spare;          /* the longest red, and whether the older controllers must keep to it too */
    double w[200];                                   /* weights of the learned controller, or settings of the pilot */
    double turn_from, turn_over;                     /* drivers start to avoid a queue at turn_from metres; at turn_from + turn_over all do */
} Option;

typedef struct {
    double q[MS], now[MS], total[MS];                /* queue, arrival rate now, all arrivals */
    double seen_end[MS], est[MS], lit[MS], passed[MS], num[MS], den[MS];
    int strikes[MS], blind[MS], last_obs[MS];
    double length, eta[MP], again, told[MP], delay_area[MS], delay_out[MS], share[MP];
    int phase, since, start, last_served[MS], next_plan, frozen, last_cross;
    double onroad[MA], fl[MS], rate[MS];
    int amb_k, amb_at, back; double amb_ahead;
    int asked[CHECKS + 1]; double held[CHECKS + 9][MS];   /* asked: bit set of streams for each quarter hour; held: cars that agreed to come then */
} State;

static uint64_t mix(uint64_t *s) {                    /* splitmix64 */
    uint64_t z = (*s += 0x9E3779B97F4A7C15ull);
    z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9ull;
    z = (z ^ (z >> 27)) * 0x94D049BB133111EBull;
    return z ^ (z >> 31);
}
static double uni(uint64_t *s) { return (mix(s) >> 11) * 0x1.0p-53; }
static double normal(uint64_t *s) { return sqrt(-2 * log(1 - uni(s))) * cos(6.283185307179586 * uni(s)); }
static double clip(double x, double lo, double hi) { return x < lo ? lo : x > hi ? hi : x; }
static int hour_of(int t) { return t / 3600 < HOURS ? t / 3600 : HOURS - 1; }

/* An hourly table read between the middles of the hours. */
static double between(double table[HOURS][MS], int k, double t) {
    double h = clip(t / 3600 - 0.5, 0, HOURS - 1);
    int i = (int)h;
    return i + 1 < HOURS ? table[i][k] + (h - i) * (table[i + 1][k] - table[i][k]) : table[i][k];
}

/* ---- what the cameras report -------------------------------------------------------------------- */
static int failing(const Option *o, int t) { return o->failure && t >= o->fail_from && t < o->fail_to; }

static double look(const Junction *g, const Option *o, const State *s, int k, int t, uint64_t *noise) {
    double most = SIGHT_M * g->lanes[g->approach[k]] / SPACE;
    double q = (s->q[k] < most ? s->q[k] : most) * clip(1 + o->sensor_sd * normal(noise), 0, 2);
    if (failing(o, t)) {
        int here = g->approach[k] == o->fail_approach;
        if (o->failure == ALL_DARK || (o->failure == DARK && here)) return 0;
        if (o->failure == STUCK && here) return 400 * g->lanes[g->approach[k]] / SPACE;
        if (o->failure == UNDERCOUNT && here) return q / 2;
    }
    return q;
}

/* Longest green phase p may still get so that nobody else waits longer than RED_MAX. The signal box itself holds this rule,
   whatever the computer asks for. */
static double red_limit(const Junction *g, const State *s, int p, int t) {
    int n = g->phases, h = hour_of(t);
    double limit = 1e9, between_us = 0;
    for (int i = 1; i < n; i++) {
        int j = (p + i) % n;
        if (g->police[h][j] <= 0) continue;
        for (int k = 0; k < g->streams; k++) if ((g->serves[k] >> j & 1) && !(g->serves[k] >> p & 1)) {
            double most = RED_MAX - (t - s->last_served[k]) - between_us - LOST;
            if (most < limit) limit = most;
        }
        between_us += g->crossing >> j & 1 ? g->police[h][j] : GREEN_MIN + LOST;
    }
    return limit;
}

/* ---- Choke Guard ---------------------------------------------------------------------------------
   Plans one full round of greens at the start of each green, and looks again when that green should end.
     1. How many wait, and how many will arrive: the daily pattern, corrected by what today looks like.
     2. How long each phase needs to clear its queue.
     3. If that fits in the longest allowed cycle, clear everything. If not, leave some queue everywhere:
        level * flow^p3 cars on each stream. With p3 = 1 all queues end equally long in metres. With p3 below 0
        wide roads, which move more cars each second, are cleared first.
     4. Never send more cars into the next road than it has room for.
     5. End early when the queue is gone. Go on for a while when the new plan still wants it.
   going = 1 asks how many more seconds the running green should get. */
static double guard(const Junction *g, const Option *o, State *s, int p, int t, const State *all, const Junction *net, int going) {
    int n = g->phases, h = hour_of(t), blind = 0, live = 0;
    double rate[MS], q[MS], cap[MS], ahead[MS];
    for (int k = 0; k < g->streams; k++) {
        double usual = between((double(*)[MS])g->pattern, k, t) + 1e-6, care = s->blind[k] && o->use_fallback ? BLIND_CARE : 1, seen = s->est[k];
        double today = clip((s->num[k] + 3) / (s->den[k] + 3), 0.4, 2.0);   /* the last 15 minutes against a usual day */
        rate[k] = care > 1 ? usual * care : o->use_pattern ? usual * (o->use_live ? today : 1) : s->den[k] > 0 ? s->num[k] / s->den[k] * usual : usual;
        int a = g->approach[k];
        q[k] = seen; ahead[k] = 0;
        if (o->use_links && g->room_m[a] < 1e8 && !(failing(o, t) && o->failure == NO_LINK)) {
            double sum = 0;                           /* cars already on their way from the last signal */
            for (int m = 0; m < g->streams; m++) if (g->approach[m] == a) sum += g->pattern[h][m];
            q[k] += s->onroad[a] * g->pattern[h][k] / (sum + 1e-9);
            ahead[k] = g->room_m[a] / 8.3;            /* so the pattern only adds those who come after them */
        }
        cap[k] = 1e9;
        if (o->use_links && g->to_junction[k] >= 0 && !(failing(o, t) && o->failure == NO_LINK)) {
            const Junction *d = &net[g->to_junction[k]];
            const State *ds = &all[g->to_junction[k]];
            int da = g->to_approach[k];
            double held = ds->onroad[da], out = 0;
            for (int m = 0; m < d->streams; m++) if (d->approach[m] == da) held += ds->q[m], out += 0.3 * d->flow[m];
            double room = 0.9 * d->room_m[da] * d->lanes[da] / SPACE - held;
            cap[k] = clip(room / (g->flow[k] * g->to_share[k] - out > 0.05 ? g->flow[k] * g->to_share[k] - out : 0.05), 0, 1e9);
        }
        live++;
        blind += s->blind[k];
    }
    if (o->use_fallback && 2 * blind >= live) {        /* step 2 of the ladder: mostly blind, so run the stored plan */
        double at = 0;
        for (int i = 0; i < n; i++) { int j = (p + i) % n; s->eta[j] = at; at += g->retimed[h][j]; }
        s->again = at;
        return going ? 0 : clip(red_limit(g, s, p, t) + LOST, GREEN_MIN + LOST, g->retimed[h][p]);
    }
    double budget = o->p1, need[MP], give[MP];
    for (int j = 0; j < n; j++) {
        if (g->crossing >> j & 1) budget -= g->police[h][j];
        else budget -= LOST;
        give[j] = g->crossing >> j & 1 ? g->police[h][j] - LOST : GREEN_MIN;
    }
    double lo = 0, hi = 0;                             /* how much queue is left over; see below */
    for (int round = 0; round < 14; round++) {
        double level = round == 0 ? 0 : 0.5 * (lo + hi), sum = 0;
        for (int pass = 0; pass < 2; pass++) {
            double at = going ? 0 : LOST;
            sum = 0;
            for (int i = 0; i < n; i++) {
                int j = (p + i) % n;
                if (g->crossing >> j & 1) { need[j] = g->police[h][j] - LOST; if (g->police[h][j] > 0) at += g->police[h][j]; continue; }
                if (g->police[h][j] <= 0) { need[j] = -LOST; at += 0; continue; }
                double least = going && i == 0 ? 0 : GREEN_MIN, want = least;
                for (int k = 0; k < g->streams; k++) if (g->serves[k] >> j & 1) {
                    double before = 0; int then = j;
                    for (int m = 0; m < i; m++) {
                        int jm = (p + m) % n;
                        if ((g->serves[k] >> jm & 1) && g->police[h][jm] > 0) before += give[jm];
                    }
                    do then = (then + 1) % n; while (g->police[h][then] <= 0 && then != j);
                    if (then != j && (g->serves[k] >> then & 1)) continue;   /* it stays green in the next phase, which can finish the job */
                    double w;
                    {
                        double left = q[k] + rate[k] * (at > ahead[k] ? at - ahead[k] : 0) - g->flow[k] * before - level * pow(g->flow[k], o->p3);
                        w = left / clip(g->flow[k] - rate[k], 0.25 * g->flow[k], 1e9) + 1;
                        if (w > cap[k]) w = cap[k];
                        if (o->use_fallback) { double floor = o->p2 * (g->retimed[h][j] - LOST); if (w < floor && rate[k] * at > 3) w = floor; }
                    }
                    if (w > want) want = w;
                }
                need[j] = give[j] = clip(want, least, budget);
                at += need[j] + LOST;
                sum += need[j];
            }
        }
        if (round == 0) { if (sum <= budget) break; hi = 3000; }
        else if (sum > budget) lo = level; else hi = level;
        if (round == 12) lo = hi;                      /* finish on a level that fits */
    }
    if (need[p] > red_limit(g, s, p, t)) need[p] = clip(red_limit(g, s, p, t), going ? 0 : GREEN_MIN, 1e9);
    double at = 0;
    for (int i = 0; i < n; i++) { int j = (p + i) % n; s->eta[j] = at; at += need[j] + LOST; }
    s->again = at;                                     /* when this phase starts again */
    return going ? need[p] : need[p] + LOST;
}

/* After each red the queue must have grown about as the daily pattern says. If it did not, the camera is not to be trusted. */
static void check_camera(const Junction *g, const Option *o, State *s, int k, int t, uint64_t *noise) {
    double seen = look(g, o, s, k, t, noise), rise = seen - s->seen_end[k];
    double usual = between((double(*)[MS])g->pattern, k, t) * (t - s->last_served[k]);
    if (usual > 3) s->strikes[k] = fabs(rise) < 0.12 * usual ? s->strikes[k] + 1 : s->strikes[k] > 3 ? s->strikes[k] - 2 : 0;
    if (s->strikes[k] > 6) s->strikes[k] = 6;
    int doubt = 0;                                     /* one camera watches the whole approach, so all its queues go blind together */
    for (int m = 0; m < g->streams; m++) if (g->approach[m] == g->approach[k]) doubt |= s->strikes[m] >= 3;
    for (int m = 0; m < g->streams; m++) if (g->approach[m] == g->approach[k]) {
        if (doubt && !s->blind[m]) s->est[m] = 300 * between((double(*)[MS])g->pattern, m, t);   /* what a few missed rounds leave behind */
        s->blind[m] = doubt;
    }
}

static void observe(const Junction *g, const Option *o, State *s, int k, int t, uint64_t *noise) {
    double seen = look(g, o, s, k, t, noise), dt = t - s->last_obs[k], out = s->passed[k];
    if (failing(o, t) && (o->failure == ALL_DARK || (o->failure == DARK && g->approach[k] == o->fail_approach))) out = 0;
    if (failing(o, t) && o->failure == UNDERCOUNT && g->approach[k] == o->fail_approach) out /= 2;
    double fade = exp(-dt / 900), came = seen - s->total[k] + out;    /* total[] keeps the queue seen last time */
    s->num[k] = s->num[k] * fade + came;
    s->den[k] = s->den[k] * fade + between((double(*)[MS])g->pattern, k, t) * dt;
    double today = o->use_live ? clip((s->num[k] + 3) / (s->den[k] + 3), 0.4, 2.0) : 1;
    double guess = s->est[k] + between((double(*)[MS])g->pattern, k, t) * today * dt - out;   /* last estimate, plus arrivals, minus departures */
    if (o->use_fallback && s->blind[k]) {              /* step 1 of the ladder: count with the daily pattern and the green it got */
        guess = s->est[k] + BLIND_CARE * between((double(*)[MS])g->pattern, k, t) * dt - g->flow[k] * s->lit[k];
        s->est[k] = clip(guess, 0, SIGHT_M * g->lanes[g->approach[k]] / SPACE);
    } else s->est[k] = 0.5 * seen + 0.5 * (guess > 0 ? guess : 0);
    s->lit[k] = 0;
    s->total[k] = seen; s->passed[k] = 0; s->last_obs[k] = t;
}


/* ---- the two new controllers ----------------------------------------------------------------------
   Both look every second, keep the published order of the phases, and only decide when to end a green. */
static int fresh(const Option *o) { return o->control == PILOT || o->control == LEARN; }

/* Counting at a change of phase: today against a usual day, and how fast this road really empties. */
static void tally(const Junction *g, const Option *o, State *s, int k, int t, uint64_t *noise) {
    double seen = look(g, o, s, k, t, noise), dt = t - s->last_obs[k], out = s->passed[k];
    if (failing(o, t) && (o->failure == ALL_DARK || (o->failure == DARK && g->approach[k] == o->fail_approach))) out = 0;
    if (failing(o, t) && o->failure == UNDERCOUNT && g->approach[k] == o->fail_approach) out /= 2;
    double fade = exp(-dt / 900), came = seen - s->total[k] + out;
    s->num[k] = s->num[k] * fade + came;
    s->den[k] = s->den[k] * fade + between((double(*)[MS])g->pattern, k, t) * dt;
    if (!s->blind[k] && s->lit[k] >= 10 && seen > 4 && out > 0)
        s->fl[k] = clip(0.85 * s->fl[k] + 0.15 * out / s->lit[k], 0.5 * g->flow[k], 1.3 * g->flow[k]);
    s->lit[k] = 0; s->total[k] = seen; s->passed[k] = 0; s->last_obs[k] = t;
}

static double rate_now(const Junction *g, const Option *o, const State *s, int k, int t) {
    double usual = between((double(*)[MS])g->pattern, k, t) + 1e-6;
    if (s->blind[k] && o->use_fallback) return usual * (o->second_eye > 0 ? 1.0 : BLIND_CARE);
    return usual * (o->use_live ? clip((s->num[k] + 3) / (s->den[k] + 3), 0.4, 2.0) : 1);
}

static void watch(const Junction *g, const Option *o, State *s, int t, uint64_t *noise, double *rate) {
    for (int k = 0; k < g->streams; k++) {
        int lit = (g->serves[k] >> s->phase & 1) && t - s->start >= LOST;
        double most = SIGHT_M * g->lanes[g->approach[k]] / SPACE;
        if (t % 20 < 2) s->rate[k] = rate_now(g, o, s, k, t);
        rate[k] = s->rate[k];
        double e = s->est[k] + 2 * (rate[k] - (lit ? s->fl[k] : 0));
        if (e < 0) e = 0;
        if (s->blind[k] && o->use_fallback) {
            if (o->second_eye > 0 && t % 300 == 0) {       /* phones: every five minutes, rough */
                double q = (s->q[k] < most ? s->q[k] : most) * clip(1 + o->second_eye * normal(noise), 0, 2);
                e += 0.6 * (q - e);
            }
        } else e += 0.5 * (look(g, o, s, k, t, noise) - e);
        s->est[k] = clip(e, 0, most);
    }
}

static int after(const Junction *g, int h, int p) {
    int n = p;
    do n = (n + 1) % g->phases; while (g->police[h][n] <= 0 && n != p);
    return n;
}

/* Fluid look ahead. Hold the green for `more` seconds, then clear the queues phase by phase, at most `cap` times the stored green.
   The price is the expected time with a queue at the police mark, plus a little for all queues. */
static double future(const Junction *g, const Option *o, const State *s, const double *rate, int h, double in, double more, double cap) {
    double q[MS], price = 0, at = 0, horizon = o->w[0], mark = o->w[1], soft = o->w[2], wait = o->w[3];
    int p = s->phase;
    memcpy(q, s->est, sizeof q);
    for (int step = 0; step < 24 && at < horizon; step++) {
        double dead = step ? LOST : in < LOST ? LOST - in : 0, d;
        if (step == 0) d = dead + more;
        else if (g->crossing >> p & 1) d = g->police[h][p];
        else {
            double need = GREEN_MIN;
            int nx = after(g, h, p);
            for (int k = 0; k < g->streams; k++) if ((g->serves[k] >> p & 1) && !(g->serves[k] >> nx & 1)) {
                double c = (q[k] + rate[k] * LOST) / clip(s->fl[k] - rate[k], 0.2 * s->fl[k], 1e9);
                if (c > need) need = c;
            }
            d = LOST + clip(need, GREEN_MIN, cap * (g->retimed[h][p] - LOST) > GREEN_MIN ? cap * (g->retimed[h][p] - LOST) : GREEN_MIN);
        }
        if (at + d > horizon) d = horizon - at;
        for (int part = 0; part < 3; part++) {              /* three looks inside every phase */
            double dt = d / 3, len[MA] = {0}, most = 0, all = 0;
            for (int k = 0; k < g->streams; k++) {
                double lit = 0;
                if ((g->serves[k] >> p & 1) && !(g->crossing >> p & 1)) lit = clip((part + 1) * dt - dead, 0, dt);
                q[k] += rate[k] * dt - s->fl[k] * lit;
                if (q[k] < 0) q[k] = 0;
                len[g->approach[k]] += q[k] * SPACE / g->lanes[g->approach[k]];
            }
            for (int a = 0; a < g->approaches; a++) { all += len[a]; if (len[a] > most) most = len[a]; }
            double x = (most - mark) / soft;
            price += dt * (1 / (1 + exp(-x)) + wait * all / 250);
        }
        at += d; p = after(g, h, p);
    }
    double most = 0, len[MA] = {0};
    for (int k = 0; k < g->streams; k++) len[g->approach[k]] += q[k] * SPACE / g->lanes[g->approach[k]];
    for (int a = 0; a < g->approaches; a++) if (len[a] > most) most = len[a];
    return price + o->w[4] * most;                           /* what is left behind at the end */
}

static double brain(const Junction *g, const Option *o, const State *s, const double *rate, int h, int t) {
    enum { IN = 16, HID = 10 };
    double f[IN], len[MA] = {0}, ahead[MA] = {0}, busy = 0, room = 0, load[MP] = {0}, heavy = 0;
    int p = s->phase, nx = after(g, h, p), green[MA] = {0};
    double cur = 0, red = 0, soon = 0, next = 0, waited = 0, in = t - s->start;
    double eta[MP], at = LOST; int j = p;
    for (int i = 0; i < g->phases; i++) { j = after(g, h, j); eta[j] = at; at += g->crossing >> j & 1 ? g->police[h][j] : 0.6 * g->retimed[h][j]; if (j == p) break; }
    for (int k = 0; k < g->streams; k++) {
        int a = g->approach[k], on = g->serves[k] >> p & 1; double m = s->est[k] * SPACE / g->lanes[a] / 250, wait = 1e9;
        len[a] += m; green[a] |= on;
        for (int i = 0; i < g->phases; i++) if ((g->serves[k] >> i & 1) && g->police[h][i] > 0 && i != p && eta[i] < wait) wait = eta[i];
        if (wait > 400) wait = on ? at : 0;
        ahead[a] += m + (on ? 0 : rate[k] * wait * SPACE / g->lanes[a] / 250);
        if (on && !(g->serves[k] >> nx & 1)) { room += s->fl[k]; if (s->est[k] > 1.5) busy += s->fl[k]; if (m > cur) cur = m; }
        if (!on) { if (t - s->last_served[k] > waited) waited = t - s->last_served[k]; if (g->serves[k] >> nx & 1) next += m; }
        int last = 0; for (int i = 0; i < g->phases; i++) if (g->serves[k] >> i & 1) last = i;
        if (rate[k] / s->fl[k] > load[last]) load[last] = rate[k] / s->fl[k];
    }
    for (int i = 0; i < g->phases; i++) heavy += load[i];
    for (int a = 0; a < g->approaches; a++) if (!green[a]) { if (len[a] > red) red = len[a]; if (ahead[a] > soon) soon = ahead[a]; }
    f[0] = cur; f[1] = room > 0 ? busy / room : 0; f[2] = red; f[3] = soon; f[4] = in / 60; f[5] = waited / RED_MAX;
    f[6] = heavy; f[7] = next; f[8] = at / 200; f[9] = (in - LOST) / clip(g->retimed[h][p] - LOST, 8, 200); f[10] = 1;
    double second = 0, close = 0, weak = 0, grow = 0, usual = 0;      /* what the first version could not see */
    for (int a = 0; a < g->approaches; a++) { if (len[a] > 0.75) close += 0.5; if (!green[a] && len[a] < red && len[a] > second) second = len[a]; }
    for (int k = 0; k < g->streams; k++) { weak += s->fl[k] / g->flow[k] / g->streams; grow += between((double(*)[MS])g->pattern, k, t + 1800); usual += between((double(*)[MS])g->pattern, k, t); }
    f[11] = second; f[12] = close; f[13] = 5 * (weak - 1); f[14] = 3 * (grow / (usual + 1e-6) - 1); f[15] = room / 2;
    if (o->spare & 1) for (int i = 11; i < IN; i++) f[i] = 0;
    const double *w = o->w; double sum = 0;
    for (int i = 0; i < HID; i++) { double x = 0; for (int q = 0; q < IN; q++) x += w[i * IN + q] * f[q]; sum += w[IN * HID + i] * tanh(x); }
    for (int q = 0; q < IN; q++) sum += w[IN * HID + HID + q] * f[q];   /* and a straight line past the hidden layer */
    return sum;
}

/* 1: end this green now. */
static int fresh_ends(const Junction *g, const Option *o, State *s, int t, uint64_t *noise) {
    int p = s->phase, h = hour_of(t), blind = 0;
    double in = t - s->start, rate[MS];
    if (t & 1) return 0;                                      /* two looks a second apart tell nothing new */
    watch(g, o, s, t, noise, rate);
    if (g->crossing >> p & 1) return in >= g->police[h][p] - 0.5;
    if (in < LOST + GREEN_MIN) return 0;
    if (red_limit(g, s, p, t) <= 0) return 1;
    for (int k = 0; k < g->streams; k++) blind += s->blind[k];
    if (o->use_fallback && 2 * blind >= g->streams && o->second_eye <= 0) return in >= g->retimed[h][p] - 0.5;
    if (o->control == LEARN) return brain(g, o, s, rate, h, t) < 0;
    static const double more[] = {0, 3, 7, 13, 22, 36}, cap[] = {0.6, 1.0, 1.6, 2.6};
    double stop = 1e18, stay = 1e18;
    for (int c = 0; c < 4; c++) for (int m = 0; m < 6; m++) {
        double v = future(g, o, s, rate, h, in, more[m], cap[c]);
        if (m) { if (v < stay) stay = v; } else if (v < stop) stop = v;
    }
    return stop <= stay;
}

/* ---- length of the phase that starts now --------------------------------------------------------- */
static double phase_length(const Junction *g, const Option *o, State *s, int p, int t, const State *all, const Junction *net) {
    int h = hour_of(t);
    if (g->crossing >> p & 1) {
        if (o->control == GUARD) for (int i = 0; i < g->phases; i++) s->eta[i] = -1;
        return g->police[h][p];
    }
    if (o->failure == CRASH && failing(o, t) && o->control == GUARD)
        return clip(red_limit(g, s, p, t) + LOST, GREEN_MIN + LOST, g->retimed[h][p]);   /* step 3: the box runs its stored plan */
    switch (o->control) {
        case POLICE: return g->police[h][p];
        case RETIMED: return g->retimed[h][p];
        case DELAY: {
            double cycle = 0, fixed = 0, sum = 0;
            for (int j = 0; j < g->phases; j++) {
                cycle += g->police[h][j];
                if (g->crossing >> j & 1) fixed += g->police[h][j]; else if (g->police[h][j] > 0) fixed += LOST, sum += s->share[j];
            }
            if (sum <= 0 || g->police[h][p] <= 0) return g->police[h][p];
            double free = cycle - fixed;
            return LOST + clip(free * s->share[p] / sum, GREEN_MIN, free);
        }
        case GUARD: return g->police[h][p] <= 0 ? 0 : guard(g, o, s, p, t, all, net, 0);
        default: return 1e9;                           /* the others decide every second. actuated and max pressure decide every second */
    }
}

static double pressure(const Junction *g, const double *q, int p) {
    double sum = 0;
    for (int k = 0; k < g->streams; k++) if (g->serves[k] >> p & 1) sum += g->flow[k] * q[k];
    return sum;
}

/* Choke Guard while a green runs: 1 keeps it on, 0 lets it end (at once when the queue is gone). */
static int keep_green(const Junction *g, const Option *o, State *s, int t, uint64_t *noise, const State *all, const Junction *net) {
    int p = s->phase, h = hour_of(t), waiting = 0;
    for (int k = 0; k < g->streams; k++) if (g->serves[k] >> p & 1) {
        if (o->use_fallback && s->blind[k]) waiting = 1;             /* cannot see, so keep to the plan */
        else if (look(g, o, s, k, t, noise) > 1.0) waiting = 1;
    }
    if (!waiting && !(o->use_fallback && t - s->start < LOST + o->p2 * (g->retimed[h][p] - LOST))) { s->length = t - s->start; return 0; }
    if (t - s->start < s->length - 0.5) return 1;
    for (int k = 0; k < g->streams; k++) observe(g, o, s, k, t, noise);
    double more = waiting ? guard(g, o, s, p, t, all, net, 1) : 0;
    if (more < 3) return 0;
    s->length = t - s->start + (more < 12 ? more : 12);
    return 1;
}

/* Next phase, for the two controllers that decide every second. -1 keeps the present one. */
static int switch_now(const Junction *g, const Option *o, State *s, int t, uint64_t *noise) {
    int h = hour_of(t), p = s->phase, n = g->phases, next = p;
    double q[MS], in = t - s->start;
    if (g->crossing >> p & 1) { if (in < g->police[h][p]) return -1; s->last_cross = t; }
    else if (in < LOST + (o->control == PRESSURE ? o->p1 : GREEN_MIN)) return -1;
    do next = (next + 1) % n; while (g->police[h][next] <= 0 && next != p);
    if (o->cap_all && !(g->crossing >> p & 1) && red_limit(g, s, p, t) <= 0) return next;
    if (o->control == ACTUATED) {
        if (g->crossing >> p & 1 || in >= o->p1 * g->police[h][p]) return next;
        for (int k = 0; k < g->streams; k++) if ((g->serves[k] >> p & 1) && look(g, o, s, k, t, noise) > 1.0) return -1;
        return next;
    }
    if (g->crossing && t - s->last_cross > 150 && !(g->crossing >> p & 1))
        for (int j = 0; j < n; j++) if ((g->crossing >> j & 1) && g->police[h][j] > 0) return j;
    for (int k = 0; k < g->streams; k++) {
        q[k] = look(g, o, s, k, t, noise);
        if (t - s->last_served[k] > 200 && !(g->serves[k] >> p & 1))    /* nobody waits for ever */
            for (int j = 0; j < n; j++) if ((g->serves[k] >> j & 1) && g->police[h][j] > 0) return j;
    }
    int best = -1; double most = -1;
    for (int j = 0; j < n; j++) if (!(g->crossing >> j & 1) && g->police[h][j] > 0) {
        double v = pressure(g, q, j);
        if (v > most) most = v, best = j;
    }
    if (g->crossing >> p & 1) return best;
    return best != p && most > (1 + o->p2) * pressure(g, q, p) ? best : -1;
}

/* came, when given, adds up who joined each queue in each hour: what a camera could have counted. */
/* ---- the day ---------------------------------------------------------------------------------------
   out, for each junction: [0] checks with a jam, [1] sum of queue metres at jammed checks, [2] PCU-seconds waited,
   [3] PCU let through, [4] longest red, [5] seconds blocked by a full road ahead, [6] sum of |countdown error|,
   [7] countdowns, [8] longest queue in metres, [9] seconds run in a fallback step, [10..10+CHECKS) worst queue at each check,
   then MA waits and MA vehicle counts, one for each approach, and last the PCU that turned away from the queue. */
enum { HEAD = 10, WIDTH = HEAD + CHECKS + 2 * MA + 1 + 4 };  /* the last four: PCU-seconds that asked drivers waited at home, ambulance seconds, ambulances, jammed approaches */
int out_width(void) { return WIDTH; }
int state_bytes(void) { return (int)sizeof(State); }
int junction_bytes(void) { return (int)sizeof(Junction); }

/* The phase after this one. A phase may be passed over when its queues are short and nobody there has waited long; people on foot never are. */
static int chosen(const Junction *g, const Option *o, const State *s, int t) {
    int h = hour_of(t), p = s->phase, j = after(g, h, p);
    if (!(o->spare & 2) || o->control != LEARN) return j;
    const double *w = o->w + 186;
    for (int tries = 0; tries < g->phases && j != p; tries++) {
        if (g->crossing >> j & 1) return j;
        double most = 0, wait = 0; int blind = 0;
        for (int k = 0; k < g->streams; k++) if ((g->serves[k] >> j & 1) && !(g->serves[k] >> p & 1)) {
            double m = s->est[k] * SPACE / g->lanes[g->approach[k]] / 250;
            if (m > most) most = m;
            if (t - s->last_served[k] > wait) wait = t - s->last_served[k];
            blind |= s->blind[k];
        }
        if (blind || most > 0.3 * exp(w[0]) || wait > 90 * exp(w[1])) return j;   /* worth stopping for */
        j = after(g, h, j);
    }
    return after(g, h, p);
}

static int longest_wait(const Junction *g, const State *s, int t) {
    int most = 0;
    for (int k = 0; k < g->streams; k++) if (!(g->serves[k] >> s->phase & 1) && t - s->last_served[k] > most) most = t - s->last_served[k];
    return most;
}

/* The lights at one second: the only place where a controller touches the world. */
static void lights(const Junction *net, int i, const Option *o, State *st, int t, uint64_t *noise, double *w) {
    const Junction *g = &net[i]; State *s = &st[i];
    int next = -1, crash = o->failure == CRASH && failing(o, t) && (o->control == GUARD || fresh(o));
    if (crash && !o->use_fallback && t < o->fail_from + 1800) { /* nobody has come yet: the lights stay as they are */ }
    else if (o->priority > 0 && s->amb_k >= 0 && longest_wait(g, s, t) < 300 && !(g->crossing >> s->phase & 1)) {   /* make way: hold its green, or go straight to it */
        if (!(g->serves[s->amb_k] >> s->phase & 1) && t - s->start >= LOST + GREEN_MIN)
            for (int j = 0; j < g->phases; j++) if ((g->serves[s->amb_k] >> j & 1) && g->police[hour_of(t)][j] > 0) next = j;
        if (next >= 0 && !s->back) s->back = 1 + after(g, hour_of(t), s->phase);     /* remember whose turn it was */
        if (fresh(o) && !(t & 1)) { double rate[MS]; watch(g, o, s, t, noise, rate); }
    }
    else if (fresh(o) && crash && o->use_fallback) {     /* the cameras still work: the signal box stays green while cars wait */
        Option box = *o;
        box.control = ACTUATED; box.p1 = 2.0; box.cap_all = 1;
        next = switch_now(g, &box, s, t, noise);
    }
    else if (fresh(o) && crash) { if (t - s->start >= g->police[hour_of(t)][s->phase]) next = after(g, hour_of(t), s->phase); }
    else if (fresh(o)) { if (fresh_ends(g, o, s, t, noise)) next = chosen(g, o, s, t); }
    else if (o->control == ACTUATED || o->control == PRESSURE) next = switch_now(g, o, s, t, noise);
    else if (o->control == GUARD && !(g->crossing >> s->phase & 1) && !(crash) && t - s->start >= LOST + GREEN_MIN && keep_green(g, o, s, t, noise, st, net)) { }
    else if (t - s->start >= s->length - 0.5) {
        next = s->phase;
        do next = (next + 1) % g->phases; while (g->police[hour_of(t)][next] <= 0);
    }
    if (o->control == DELAY && t % 300 == 0 && t) {
        for (int j = 0; j < g->phases; j++) s->share[j] = 0;
        for (int k = 0; k < g->streams; k++) {
            double wait = s->delay_area[k] / (s->delay_out[k] + 1);
            int last = 0;
            for (int j = 0; j < g->phases; j++) if (g->serves[k] >> j & 1) last = j;
            s->share[last] += wait; s->delay_area[k] = s->delay_out[k] = 0;
        }
        for (int j = 0; j < g->phases; j++) if (s->share[j] <= 0 && !(g->crossing >> j & 1)) s->share[j] = 1e-3;
    }
    if (next >= 0 && s->back && s->amb_k < 0) {          /* the ambulance is through: go back to whoever was passed over */
        next = s->back - 1; s->back = 0;
        if (g->police[hour_of(t)][next] <= 0) next = after(g, hour_of(t), next);
    }
    if (next >= 0) {
        int old = s->phase;
        for (int k = 0; k < g->streams; k++) {
            if ((g->serves[k] >> old & 1) && !(g->serves[k] >> next & 1)) {
                s->last_served[k] = t;
                if (o->control == GUARD || fresh(o)) s->seen_end[k] = look(g, o, s, k, t, noise);
            }
            if (o->control == GUARD) observe(g, o, s, k, t, noise);
            if (fresh(o)) tally(g, o, s, k, t, noise);
            if (!(g->serves[k] >> old & 1) && (g->serves[k] >> next & 1)) {
                if (t - s->last_served[k] > w[4]) w[4] = t - s->last_served[k];
                if ((o->control == GUARD || fresh(o)) && o->use_fallback) check_camera(g, o, s, k, t, noise);
            }
        }
        if (o->control == GUARD && s->told[next] > 0) w[6] += fabs(t - s->told[next]), w[7] += 1;
        s->phase = next; s->start = t;
        s->length = crash && !o->use_fallback ? g->police[hour_of(t)][next] : phase_length(g, o, s, next, t, st, net);
        if (o->control == GUARD) {              /* tell drivers when their light turns green again */
            if (s->eta[old] > 0) s->told[old] = t + s->eta[old];
            if (!(g->crossing >> next & 1)) s->told[next] = t + s->again;
        }
    }
    if (o->control == GUARD || fresh(o)) {
        int blind = 0;
        for (int k = 0; k < g->streams; k++) blind |= s->blind[k];
        w[9] += blind || (crash && o->use_fallback);
    }
}

/* Ask a quarter of an hour ahead: will the green be enough, given today's traffic and how fast the roads empty today? Only the roads that
   decide the round are asked. */
static int whom_to_ask(const Junction *g, const Option *o, const State *s, int t) {
    int h = hour_of(t + 1350), best[MP]; double y[MP] = {0}, need = 0, fixed = 0, num = 3, den = 3;
    for (int k = 0; k < g->streams; k++) num += s->num[k], den += s->den[k];
    double all = clip(num / den, 0.6, 1.6);                  /* the whole junction today: steadier than one road */
    for (int j = 0; j < g->phases; j++) { best[j] = -1; if (g->police[h][j] > 0) fixed += g->crossing >> j & 1 ? g->police[h][j] : LOST; }
    for (int k = 0; k < g->streams; k++) {
        double own = clip((s->num[k] + 6) / (s->den[k] + 6), 0.5, 1.8), rate = between((double(*)[MS])g->pattern, k, t + 1350) * 0.5 * (own + all);
        int many = 0;
        for (int j = 0; j < g->phases; j++) many += (g->serves[k] >> j & 1) && g->police[h][j] > 0;
        for (int j = 0; j < g->phases; j++) if ((g->serves[k] >> j & 1) && g->police[h][j] > 0 && rate / s->fl[k] / many > y[j]) y[j] = rate / s->fl[k] / many, best[j] = k;
    }
    for (int j = 0; j < g->phases; j++) need += y[j];
    need /= 1 - fixed / RED_MAX;
    int who = 0;
    if (need > o->ask_level) for (int j = 0; j < g->phases; j++) if (best[j] >= 0) who |= 1 << best[j];
    return who;
}

void run_day(const Junction *net, int count, const Option *o, uint64_t seed, double *out, float *trace, double *came) {
    RED_MAX = o->red_max;
    static _Thread_local double road[MJ][MA][256];     /* cars on their way, by second of arrival */
    State st[MJ];
    double slot[MJ][MA], chance[MJ][MS], mean[MJ][MS];
    uint64_t traffic = seed * 0x9E3779B97F4A7C15ull + 1, noise = seed ^ 0xABCDEF12345ull;
    double day = exp(o->day_sd * normal(&traffic)), strong[MJ][MS];
    uint64_t road_luck = seed ^ 0x5EED5EEDull, siren = seed ^ 0xA3B1ull;
    double wet = uni(&road_luck) < o->rain ? 0.85 : 1;
    for (int i = 0; i < count; i++) for (int k = 0; k < MS; k++) strong[i][k] = wet * exp(o->flow_sd * normal(&road_luck));
    double pick = uni(&traffic), where = uni(&traffic), when = uni(&traffic);
    memset(st, 0, sizeof st); memset(road, 0, sizeof road); memset(out, 0, sizeof(double) * WIDTH * count);
    for (int i = 0; i < count; i++) {
        for (int a = 0; a < MA; a++) slot[i][a] = o->slot_sd * normal(&traffic);
        int p = 0;
        while (net[i].police[0][p] <= 0) p++;
        st[i].phase = p;
        st[i].length = o->control <= RETIMED ? phase_length(&net[i], o, &st[i], p, 0, st, net) : net[i].police[0][p];
        st[i].amb_k = -1;
        for (int k = 0; k < MS; k++) st[i].fl[k] = net[i].flow[k];
        for (int j = 0; j < net[i].phases; j++) st[i].share[j] = net[i].police[0][j], st[i].eta[j] = -1;
    }
    int broken = pick < o->incident ? (int)(where * count) : -1;
    int broken_from = 7200 + (int)(when * (DAY - 14400)), broken_a = broken < 0 ? 0 : (int)(where * 997) % net[broken].approaches;
    for (int t = 0; t < DAY; t++) {
        if (t % 900 == 0 && t) for (int i = 0; i < count; i++) for (int a = 0; a < MA; a++)
            slot[i][a] = 0.6 * slot[i][a] + 0.8 * o->slot_sd * normal(&traffic);
        if (o->ask > 0 && t % 900 == 0) for (int i = 0; i < count; i++) {
            int now = t / 900;
            st[i].asked[now + 1] = whom_to_ask(&net[i], o, &st[i], t);
            for (int k = 0; k < net[i].streams; k++) if (now < CHECKS - 1) {     /* those who wait come back when it is quiet, a third at a time */
                out[i * WIDTH + WIDTH - 4] += 900 * st[i].held[now][k];
                double keep = st[i].asked[now] >> k & 1 ? 1 : 0.67;
                st[i].held[now + 1][k] += keep * st[i].held[now][k]; st[i].held[now][k] *= 1 - keep;
            }
        }
        if (t % 60 == 0) for (int i = 0; i < count; i++) for (int k = 0; k < net[i].streams; k++) {
            int a = net[i].approach[k];
            double r = between((double(*)[MS])net[i].demand, k, t) * day * exp(slot[i][a]) * (1 - o->trim);
            if (o->failure == FESTIVAL && failing(o, t)) r *= a == o->fail_approach ? 1.4 : 0.95;
            if (o->ask > 0) {
                int now = t / 900, then = now + (int)(o->ask_hold / 900);
                if (st[i].asked[now] >> k & 1) { double go = r * o->ask; r -= go; st[i].held[then < CHECKS + 8 ? then : CHECKS + 8][k] += go * 60; out[i * WIDTH + 5] += go * 60; }
                r += st[i].held[now][k] / 900;
            }
            mean[i][k] = r; chance[i][k] = exp(-r);
        }
        for (int i = 0; i < count; i++) {               /* 1. cars arrive */
            const Junction *g = &net[i]; State *s = &st[i];
            double back[MA] = {0};
            for (int k = 0; k < g->streams; k++) back[g->approach[k]] += s->q[k] * SPACE / g->lanes[g->approach[k]];
            for (int k = 0; k < g->streams; k++) {
                double u = uni(&traffic), p = chance[i][k], c = p, r = mean[i][k];
                int n = 0;
                while (u > c && n < 12) c += (p *= r / ++n);
                double leave = clip((back[g->approach[k]] - o->turn_from) / o->turn_over, 0, 1);
                s->q[k] += n * (1 - leave); out[i * WIDTH + 10 + CHECKS + 2 * MA] += n * leave;
                if (came) came[(i * HOURS + hour_of(t)) * MS + k] += n * (1 - leave);
            }
            for (int a = 0; a < g->approaches; a++) if (g->room_m[a] < 1e8) {
                double here = road[i][a][t & 255];
                if (here > 0) {
                    double sum = 1e-9;
                    for (int k = 0; k < g->streams; k++) if (g->approach[k] == a) sum += g->demand[hour_of(t)][k];
                    for (int k = 0; k < g->streams; k++) if (g->approach[k] == a) {
                        double part = here * g->demand[hour_of(t)][k] / sum;
                        s->q[k] += part;
                        if (came) came[(i * HOURS + hour_of(t)) * MS + k] += part;
                    }
                    s->onroad[a] -= here; road[i][a][t & 255] = 0;
                }
            }
        }
        for (int i = 0; i < count; i++) {               /* 2. the lights */
            lights(net, i, o, st, t, &noise, out + i * WIDTH);
        }
        for (int i = 0; i < count; i++) {               /* 3. cars go */
            const Junction *g = &net[i]; State *s = &st[i];
            double *w = out + i * WIDTH;
            for (int k = 0; k < g->streams; k++) if ((g->serves[k] >> s->phase & 1) && t - s->start >= LOST) {
                double go = g->flow[k] * strong[i][k];
                if (o->pocket > 0) for (int m = 0; m < g->streams; m++)      /* a long queue of turning cars spills in front of the others */
                    if (m != k && g->approach[m] == g->approach[k] && !(g->serves[m] >> s->phase & 1)
                        && s->q[m] * SPACE / (g->lanes[g->approach[k]] * g->flow[m] / (g->flow[k] + g->flow[m])) > o->pocket) go *= 0.6;
                s->lit[k] += 1;
                if (i == broken && g->approach[k] == broken_a && t >= broken_from && t < broken_from + 1800) go *= 0.5;
                if (go > s->q[k]) go = s->q[k];
                int d = g->to_junction[k];
                if (d >= 0 && go > 0) {                 /* a full road ahead stops them, green or not */
                    int da = g->to_approach[k];
                    double held = st[d].onroad[da];
                    for (int m = 0; m < net[d].streams; m++) if (net[d].approach[m] == da) held += st[d].q[m];
                    double room = net[d].room_m[da] * net[d].lanes[da] / SPACE - held;
                    if (room < go * g->to_share[k]) { go = room > 0 ? room / g->to_share[k] : 0; w[5] += 1; }
                    road[d][da][(t + g->travel[k]) & 255] += go * g->to_share[k];
                    st[d].onroad[da] += go * g->to_share[k];
                }
                s->q[k] -= go; s->passed[k] += go;
                if (s->amb_k == k && t >= s->amb_at) { s->amb_ahead -= go; if (s->amb_ahead <= 0) { w[WIDTH - 3] += t - s->amb_at; w[WIDTH - 2] += 1; s->amb_k = -1; } }
                s->delay_out[k] += go;
                w[3] += go; w[HEAD + CHECKS + MA + g->approach[k]] += go;
            }
            if (o->ambulances > 0) {                    /* known a minute before it joins the back of the queue */
                if (s->amb_k < 0 && uni(&siren) < o->ambulances / 3600) { s->amb_k = (int)(uni(&siren) * g->streams); s->amb_at = t + 60; s->amb_ahead = 1e9; }
                if (s->amb_k >= 0 && t == s->amb_at) s->amb_ahead = s->q[s->amb_k] + 1e-6;
            }
            double most = 0, len[MA] = {0};
            for (int k = 0; k < g->streams; k++) {
                w[2] += s->q[k]; s->delay_area[k] += s->q[k]; w[HEAD + CHECKS + g->approach[k]] += s->q[k];
                len[g->approach[k]] += s->q[k] * SPACE / g->lanes[g->approach[k]];
            }
            for (int a = 0; a < g->approaches; a++) if (len[a] > most) most = len[a];
            if (most > w[8]) w[8] = most;
            if (t % CHECK == CHECK / 2) {
                w[HEAD + t / CHECK] = most;
                if (most >= JAM_M) w[0] += 1, w[1] += most;
                for (int a = 0; a < g->approaches; a++) w[WIDTH - 1] += len[a] >= JAM_M;
            }
            if (trace) {
                float *r = trace + ((size_t)t * count + i) * (MA + 1);
                for (int a = 0; a < MA; a++) r[a] = (float)len[a];
                r[MA] = (float)(s->phase + (t - s->start < LOST ? 0.5 : 0));
            }
        }
    }
}

void run_days(const Junction *net, int count, const Option *o, const uint64_t *seeds, int days, double *out, double *came) {
    for (int d = 0; d < days; d++) run_day(net, count, o, seeds[d], out + (size_t)d * WIDTH * count, 0, came);
}

/* One decision on its own, to time it. */
double one_decision(const Junction *g, const Option *o, int t) {
    State s; double sum = 0;
    memset(&s, 0, sizeof s);
    for (int k = 0; k < g->streams; k++) s.est[k] = 10 + 5 * k;
    for (int r = 0; r < 1000; r++) sum += guard(g, o, &s, r % g->phases, t, &s, g, 0);
    return sum;
}

/* For another simulator: it keeps the queues, we keep the lights. queue and gone: PCU standing now, and PCU that left in the last second. */
void open_junction(const Junction *g, const Option *o, State *s, int t) {
    int p = 0;
    RED_MAX = o->red_max;
    memset(s, 0, sizeof *s);
    while (g->police[0][p] <= 0) p++;
    s->phase = p; s->amb_k = -1; s->start = s->last_cross = t;
    for (int k = 0; k < MS; k++) s->fl[k] = g->flow[k], s->last_served[k] = s->last_obs[k] = t;
    for (int j = 0; j < g->phases; j++) s->share[j] = g->police[0][j], s->eta[j] = -1;
    s->length = o->control <= RETIMED ? phase_length(g, o, s, p, t, s, g) : g->police[hour_of(t)][p];
}
int tick(const Junction *g, const Option *o, State *s, int t, const double *queue, const double *gone, uint64_t *noise, double *w) {
    for (int k = 0; k < g->streams; k++) {
        s->q[k] = queue[k]; s->passed[k] += gone[k]; s->delay_out[k] += gone[k]; s->delay_area[k] += queue[k];
        if ((g->serves[k] >> s->phase & 1) && t - s->start >= LOST) s->lit[k] += 1;
    }
    lights(g, 0, o, s, t, noise, w);
    return s->phase * 2 + (t - s->start < LOST);
}
