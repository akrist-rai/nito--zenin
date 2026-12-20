import type {City} from '@/lib/roads';
import {memo} from 'react';
import {useColorMode} from '@/app/providers';

// Local Web Mercator artwork from OSM (India) and Census TIGER/Line (US).
// Bounds in the same Web Mercator coordinates as roads.ts.
export const Basemap=memo(function Basemap({city}:{city:City}){
  const {dark}=useColorMode();
  const usa=city==='los-angeles';
  const source=(process.env.NEXT_PUBLIC_BASE_PATH||'')+(usa?'/streets-':'/maps/'+city+'-')+(dark?'night':'day')+'.webp';
  return <image href={source} x={usa?-290:-360} y={usa?-275:-245} width={usa?1880:1720} height={usa?1395:1056}
    preserveAspectRatio="none" pointerEvents="none" aria-hidden="true"/>;
});
export const places:[string,number,number,number?][]=[
  ['Los Angeles',589,286,22],['Santa Monica',127,329,16],['Beverly Hills',324,226,15],['Hollywood',438,159,15],['Glendale',581,87,16],['Pasadena',799,94,16],['Inglewood',419,454,16],
  ['Burbank',461,20,15],['Culver City',352,368,14],['Compton',632,601,15],['El Monte',936,217,15],['Downey',808,490,15],['Alhambra',791,188,14],['Monterey Park',804,267,14],['West Hollywood',360,196,13],
  ['Venice',212,396,14],['Koreatown',491,266,13],['East Los Angeles',738,338,14],['Hawthorne',409,575,14],['South Gate',656,473,14],['Sherman Oaks',272,82,14],['Encino',113,82,14],
  ['Griffith Park',488,116,13],['LAX',290,518,14],['Westwood',286,252,13],['Whittier',995,419,14],['San Gabriel',874,186,13],['Montebello',855,347,14],['Bell Gardens',755,443,13],['Gardena',486,614,14],['Pico Rivera',908,392,13],['Watts',604,470,13],['South LA',480,390,13],['Marina del Rey',228,462,13],['Van Nuys',224,1,14],['North Hollywood',347,6,14],['Silver Lake',533,183,13],['Pacific Palisades',87,268,13],
  ['El Segundo',289,562,13],['Lawndale',373,610,13],['Norwalk',935,582,14],['Arcadia',955,112,14],['Eagle Rock',684,100,13],['Highland Park',698,196,13],['Huntington Park',628,406,13],['Commerce',769,369,13],['Lynwood',639,522,13],['Westchester',297,483,13],['Westmont',486,497,13],['Torrance',429,699,15],['Rosemead',898,263,13],
];
export const shields:[string,number,number][]=[
  ['405',205,125],['405',311,401],['10',210,329],['10',449,315],['10',854,241],['5',544,100],['5',750,403],['101',281,52],['101',491,222],['110',539,381],['110',687,155],['105',499,524],['105',785,553],['710',686,452],['60',827,307],['134',464,76],['210',903,70],['2',640,84]
];
