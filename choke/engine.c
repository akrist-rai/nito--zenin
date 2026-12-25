/* Traffic at one signal, or a few linked signals, second by second, and the controllers that compete on it.

   Units: seconds, metres, and PCU (one car; a two-wheeler counts as half, a bus as about two).
   A day runs from 06:00 to 23:00. A phase length always includes its 4 lost seconds (yellow, all red, slow start).

   Every controller sees the same arrivals: they come from their own random stream and never depend on the lights. */
#include <math.h>
#include <stdint.h>
#include <string.h>

enum { MJ = 3, MS = 10, MA = 5, MP = 8, HOURS = 17, DAY = 61200, CHECK = 900, CHECKS = 68 };
enum { POLICE, RETIMED, ACTUATED, DELAY, PRESSURE, GUARD };                      /* controllers */
enum { FINE, DARK, STUCK, ALL_DARK, CRASH, UNDERCOUNT, FESTIVAL, NO_LINK };       /* what breaks */

#define LOST 4.0
#define GREEN_MIN 8.0      /* shortest useful green */
#define JAM_M 250.0        /* the police log starts at about this queue */
#define SIGHT_M 400.0      /* cameras and map apps together see this much of a queue */
#define BLIND_CARE 1.25    /* without a camera, expect this much more than the daily pattern */
#define RED_MAX 230.0      /* Choke Guard never keeps anybody longer */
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
    double turn_from, turn_over;                     /* drivers start to avoid a queue at turn_from metres; at turn_from + turn_over all do */
} Option;

typedef struct {
    double q[MS], now[MS], total[MS];                /* queue, arrival rate now, all arrivals */
    double seen_end[MS], est[MS], lit[MS], passed[MS], num[MS], den[MS];
    int strikes[MS], blind[MS], last_obs[MS];
    double length, eta[MP], again, told[MP], delay_area[MS], delay_out[MS], share[MP];
    int phase, since, start, last_served[MS], next_plan, frozen, last_cross;
    double onroad[MA];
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
        default: return 1e9;                           /* actuated and max pressure decide every second */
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
enum { HEAD = 10, WIDTH = HEAD + CHECKS + 2 * MA + 1 };
int out_width(void) { return WIDTH; }
int state_bytes(void) { return (int)sizeof(State); }
int junction_bytes(void) { return (int)sizeof(Junction); }

void run_day(const Junction *net, int count, const Option *o, uint64_t seed, double *out, float *trace, double *came) {
    static _Thread_local double road[MJ][MA][256];     /* cars on their way, by second of arrival */
    State st[MJ];
    double slot[MJ][MA], chance[MJ][MS], mean[MJ][MS];
    uint64_t traffic = seed * 0x9E3779B97F4A7C15ull + 1, noise = seed ^ 0xABCDEF12345ull;
    double day = exp(o->day_sd * normal(&traffic));
    double pick = uni(&traffic), where = uni(&traffic), when = uni(&traffic);
    memset(st, 0, sizeof st); memset(road, 0, sizeof road); memset(out, 0, sizeof(double) * WIDTH * count);
    for (int i = 0; i < count; i++) {
        for (int a = 0; a < MA; a++) slot[i][a] = o->slot_sd * normal(&traffic);
        int p = 0;
        while (net[i].police[0][p] <= 0) p++;
        st[i].phase = p;
        st[i].length = o->control <= RETIMED ? phase_length(&net[i], o, &st[i], p, 0, st, net) : net[i].police[0][p];
        for (int j = 0; j < net[i].phases; j++) st[i].share[j] = net[i].police[0][j], st[i].eta[j] = -1;
    }
    int broken = pick < o->incident ? (int)(where * count) : -1;
    int broken_from = 7200 + (int)(when * (DAY - 14400)), broken_a = broken < 0 ? 0 : (int)(where * 997) % net[broken].approaches;
    for (int t = 0; t < DAY; t++) {
        if (t % 900 == 0 && t) for (int i = 0; i < count; i++) for (int a = 0; a < MA; a++)
            slot[i][a] = 0.6 * slot[i][a] + 0.8 * o->slot_sd * normal(&traffic);
        if (t % 60 == 0) for (int i = 0; i < count; i++) for (int k = 0; k < net[i].streams; k++) {
            int a = net[i].approach[k];
            double r = between((double(*)[MS])net[i].demand, k, t) * day * exp(slot[i][a]) * (1 - o->trim);
            if (o->failure == FESTIVAL && failing(o, t)) r *= a == o->fail_approach ? 1.4 : 0.95;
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
            const Junction *g = &net[i]; State *s = &st[i];
            double *w = out + i * WIDTH;
            int next = -1, crash = o->failure == CRASH && failing(o, t) && o->control == GUARD;
            if (crash && !o->use_fallback && t < o->fail_from + 1800) { /* nobody has come yet: the lights stay as they are */ }
            else if (o->control == ACTUATED || o->control == PRESSURE) next = switch_now(g, o, s, t, &noise);
            else if (o->control == GUARD && !(g->crossing >> s->phase & 1) && !(crash) && t - s->start >= LOST + GREEN_MIN && keep_green(g, o, s, t, &noise, st, net)) { }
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
            if (next >= 0) {
                int old = s->phase;
                for (int k = 0; k < g->streams; k++) {
                    if ((g->serves[k] >> old & 1) && !(g->serves[k] >> next & 1)) {
                        s->last_served[k] = t;
                        if (o->control == GUARD) s->seen_end[k] = look(g, o, s, k, t, &noise);
                    }
                    if (o->control == GUARD) observe(g, o, s, k, t, &noise);
                    if (!(g->serves[k] >> old & 1) && (g->serves[k] >> next & 1)) {
                        if (t - s->last_served[k] > w[4]) w[4] = t - s->last_served[k];
                        if (o->control == GUARD && o->use_fallback) check_camera(g, o, s, k, t, &noise);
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
            if (o->control == GUARD) {
                int blind = 0;
                for (int k = 0; k < g->streams; k++) blind |= s->blind[k];
                w[9] += blind || (crash && o->use_fallback);
            }
        }
        for (int i = 0; i < count; i++) {               /* 3. cars go */
            const Junction *g = &net[i]; State *s = &st[i];
            double *w = out + i * WIDTH;
            for (int k = 0; k < g->streams; k++) if ((g->serves[k] >> s->phase & 1) && t - s->start >= LOST) {
                double go = g->flow[k];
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
                s->q[k] -= go; s->passed[k] += go; s->delay_out[k] += go;
                w[3] += go; w[HEAD + CHECKS + MA + g->approach[k]] += go;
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
