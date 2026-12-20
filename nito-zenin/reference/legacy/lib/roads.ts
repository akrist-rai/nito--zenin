import indianMaps from '../../../public/maps/india.json' with {type: 'json'};

export const cityNames = {
  bengaluru:'Bengaluru', delhi:'Delhi', mumbai:'Mumbai', hyderabad:'Hyderabad',
  chennai:'Chennai', kolkata:'Kolkata', pune:'Pune', 'los-angeles':'Los Angeles',
} as const;
export type City=keyof typeof cityNames;
export const cities=Object.keys(cityNames) as City[];
export const defaultCity:City='bengaluru';
export function isCity(value:unknown): value is City {
  return typeof value==='string' && Object.hasOwn(cityNames,value);
}
export type Place=[string,number,number,number?];
type CityData={center:[number,number,number];routes:[string,XY[]][];places:Place[]};
// Authoring plane in Web Mercator, 1,800 units per degree of longitude.
// The centerlines are simplified illustrations. No measured station coordinates
// were supplied, so a station marks the midpoint of each model section.
export type XY = [number, number];
const deg = Math.PI / 180;
const originX = (180 - 118.58) * 1800;
const originY = (180 - Math.asinh(Math.tan(34.18 * deg))/deg) * 1800;
type Road = [string, string, number[], XY[]];
// Relative demand at each segment. These are scenario parameters, not counts.
const roads:Road[] = [
  ['I-10','Santa Monica & San Bernardino', [0.84,1.01,1.60,.98,1.55,1.63,1.22,.97,.78],
    [[136,368],[160,350],[202,330],[221,327],[256,320],[285,329],[311,334],[328,332],[361,330],[390,320],[415,315],[446,316],[463,314],[485,314],[496,319],[527,319],[539,330],[576,330],[601,328],[618,313],[642,312],[660,298],[663,267],[679,246],[703,246],[731,244],[760,232],[782,233],[792,240],[854,241],[900,240],[955,242],[978,237],[1075,236]]],
  ['I-405','San Diego Freeway',[.85,.97,1.44,1.51,.96,.84,1.32,.8],
    [[195,-70],[198,28],[191,49],[198,74],[200,96],[215,114],[209,131],[220,151],[226,170],[223,180],[231,201],[249,227],[250,248],[262,270],[280,290],[285,329],[294,349],[292,365],[308,387],[312,406],[329,424],[329,451],[338,470],[339,511],[345,534],[367,549],[371,581],[399,624],[407,700]]],
  ['US-101','Hollywood & Ventura',[.72,.86,1.01,1.26,.81,1.05,1.58,1.25],
    [[-55,57],[61,57],[85,49],[106,48],[127,52],[200,52],[239,53],[303,51],[350,52],[369,67],[383,97],[403,114],[411,149],[426,163],[437,178],[442,200],[464,208],[475,210],[497,228],[522,229],[548,238],[562,247],[589,252],[614,258],[631,278],[644,280],[642,312]]],
  ['I-5','Golden State & Santa Ana',[.81,1.12,1.36,1.46,1.58,1.11,.86,1.01],
    [[414,-85],[454,-32],[476,-17],[498,9],[510,36],[526,51],[530,77],[542,95],[549,123],[568,152],[591,164],[613,195],[633,207],[628,225],[630,244],[644,280],[642,312],[682,344],[716,355],[752,404],[785,415],[816,446],[847,469],[856,488],[904,528],[935,536],[956,561],[1025,621]]],
  ['110','Harbor & Arroyo Seco',[.85,.85,1.25,1.56,1.49,1.16,.9],
    [[540,678],[540,520],[537,506],[537,451],[539,438],[539,368],[543,359],[539,330],[548,319],[552,305],[569,279],[562,247],[581,236],[606,227],[615,207],[633,207],[641,186],[666,174],[673,159],[699,154],[733,134],[749,115],[764,110],[768,78]]],
  ['I-105','Century Freeway',[.89,1.05,1.24,1.37,.86],
    [[278,540],[306,539],[318,545],[347,535],[405,535],[438,532],[458,524],[506,524],[521,532],[568,532],[590,545],[642,545],[662,554],[687,557],[707,554],[777,553],[802,550],[845,551],[883,561],[901,558]]],
  ['134 / 210','Ventura & Foothill',[.81,1.29,.86,.87,.71],
    [[350,52],[391,51],[396,62],[427,75],[467,76],[486,69],[508,48],[527,51],[569,54],[638,54],[654,63],[687,70],[718,74],[757,62],[789,62],[823,62],[865,65],[915,71],[945,77],[986,78],[1085,77]]],
  ['I-710','Long Beach Freeway',[.91,1.35,.83,.95],
    [[736,208],[732,244],[725,253],[721,314],[718,328],[701,351],[706,364],[710,379],[703,415],[688,429],[684,470],[691,512],[707,554],[711,590],[724,629],[727,675]]],
  ['SR-60','Pomona Freeway',[1.12,.92,1.27],
    [[642,312],[683,312],[720,316],[754,303],[799,304],[827,309],[839,304],[866,305],[888,293],[905,276],[934,269],[948,273],[956,289],[987,296],[1016,309],[1080,310]]],
  ['SR-2','Glendale Freeway',[.81,1.02],
    [[663,-45],[664,-16],[644,7],[638,56],[646,75],[628,109],[613,114],[603,149],[586,162],[572,189]]],
  ['SR-90','Marina Freeway',[.94],[[240,417],[269,426],[298,424],[313,429],[329,424],[346,417]]],
];

function lerp(a:XY,b:XY,u:number): XY {return [a[0]+(b[0]-a[0])*u,a[1]+(b[1]-a[1])*u];}
export function smooth(points:XY[]):XY[] {
  // Round turns without moving the two ends of a road.
  for(let j=0;j<2;j++) points=[points[0],...points.slice(1).flatMap((p,i)=>[lerp(points[i],p,.21),lerp(points[i],p,.79)]),points.at(-1)!];
  return points;
}
export function pathOf(points:XY[]){return 'M'+points.map(([x,y])=>x.toFixed(2)+','+y.toFixed(2)).join('L');}
// Street geometry in india.json is adapted from OpenStreetMap, ODbL 1.0.
// The load profiles and station IDs are simulation parameters.
function createNetwork(city: City){
 const usa=city==='los-angeles';
 const data=city==='los-angeles'?null:indianMaps[city] as CityData;
 const [lon,lat,k]=data?.center??[-118.58,34.18,1800];
 const ox=usa?originX:(lon+180)*k-500;
 const oy=usa?originY:(180-Math.asinh(Math.tan(lat*deg))/deg)*k-283;
 const geographic=([x,y]:XY):XY=>[(x+ox)/k-180, Math.atan(Math.sinh((180-(y+oy)/k)*deg))/deg];
 const code=cities.indexOf(city);
 const list:Road[]=data?data.routes.map(([name,points],r)=>{
   const loads=Array.from({length:6},(_,i)=>{
     const [x,y]=points[Math.round(i*(points.length-1)/5)];
     const central=Math.max(0,1-Math.hypot(x-500,y-283)/520);
     return .76+.43*central+.19*Math.sin((r+2)*1.93+i*1.82+code*1.57)+.32*Math.sin(2.7*r+code*.87+i*.32)**2;
   });
   return ['R'+String(r+1).padStart(2,'0'),name,loads,points];
 }):roads;
 const routes=list.map(([id,name])=>({id,name}));
 const sections = list.flatMap(([id,name,loads,nodes],route)=>{
  const points=usa?smooth(nodes):nodes;
  const dist=[0];
  for(let i=1;i<points.length;i++) dist.push(dist[i-1]+Math.hypot(points[i][0]-points[i-1][0],points[i][1]-points[i-1][1]));
  const len=dist.at(-1)!/loads.length;
  function at(d:number) {
    const i=dist.findIndex(x=>x>=d);
    if(i<0)return points.at(-1)!;
    return i===0?points[0]:lerp(points[i-1],points[i],(d-dist[i-1])/(dist[i]-dist[i-1]));
  }
  return loads.map((load,k)=>{
    const a=k*len,b=(k+1)*len;
    const middle=at((a+b)/2);
    return {id,name,route,k,load,middle,geo:geographic(middle),miles:len*111.32*Math.cos(lat*deg)/k/1.609344,
      path:pathOf([at(a),...points.filter((_,i)=>dist[i]>a&&dist[i]<b),at(b)])};
  });
});
 return {city,name:cityNames[city],usa,unit:usa?'mph':'km/h',places:data?.places??[],routes,sections,originX:ox,originY:oy,world:k*360};
}
export type Network=ReturnType<typeof createNetwork>;
const cache=new Map<City,Network>();
export function networkFor(city:City){
 if(!cache.has(city))cache.set(city,createNetwork(city));
 return cache.get(city)!;
}
export const sensorLabel=(i:number)=>'S'+String(i+1).padStart(2,'0');
