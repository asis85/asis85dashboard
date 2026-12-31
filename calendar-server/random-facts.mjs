// Shared, bounded public trivia pool. Keep a substantial local selection so
// provider outages and duplicate upstream responses do not create tiny loops.
export const fallbackFacts=[
 'Octopuses have three hearts.',
 'A day on Venus lasts longer than a Venusian year.',
 'Light from the Sun takes about eight minutes to reach Earth.',
 'The Moon reflects sunlight rather than producing its own visible light.',
 'Jupiter is the largest planet in the solar system.',
 'Saturn has a lower average density than liquid water.',
 'Mars has two small moons, Phobos and Deimos.',
 'Uranus rotates on an axis tilted almost sideways.',
 'Neptune takes about 165 Earth years to orbit the Sun.',
 'The Sun contains almost all the mass in our solar system.',
 'A lunar eclipse occurs when Earth passes between the Sun and the Moon.',
 'The same side of the Moon generally faces Earth because its rotation is synchronized with its orbit.',
 'A light-year measures distance, not time.',
 'The International Space Station orbits Earth roughly every 90 minutes.',
 'The seasons on Earth are caused primarily by the tilt of its axis.',
 'Sound travels faster through water than through air.',
 'Lightning heats the air around it, producing the sound we call thunder.',
 'Ice floats because solid water is less dense than liquid water.',
 'A rainbow forms when sunlight is refracted and reflected inside water droplets.',
 'White light contains a mixture of visible wavelengths.',
 'A compass needle aligns with the local magnetic field.',
 'An echo is a reflection of sound waves.',
 'A prism can separate white light into its component colors.',
 'In a vacuum, objects fall with the same acceleration regardless of their mass.',
 'The speed of light in a vacuum is about 300,000 kilometers per second.',
 'An atom is made up of a nucleus surrounded by electrons.',
 'Helium is lighter than the air around us.',
 'Diamond and graphite are both forms of carbon.',
 'Rust forms when iron reacts with oxygen in the presence of moisture.',
 'Water boils at a lower temperature at higher elevations.',
 'Most of the air we breathe is nitrogen.',
 'The human body has 23 pairs of chromosomes in most cells.',
 'The skin is the largest organ of the human body.',
 'The smallest bones in the human body are in the middle ear.',
 'Red blood cells carry oxygen using a protein called hemoglobin.',
 'The diaphragm is an important muscle for breathing.',
 'The iris controls how much light enters the eye by changing the pupil size.',
 'The cornea helps focus light entering the eye.',
 'Plants use photosynthesis to turn light energy into chemical energy.',
 'Tree rings can record information about past growing conditions.',
 'Fungi are a separate kingdom from plants and animals.',
 'A mushroom is the reproductive structure of certain fungi.',
 'Butterflies undergo metamorphosis from caterpillars.',
 'Bees communicate the direction and distance of food sources through a waggle dance.',
 'Many bats use echolocation to navigate and locate prey.',
 'Whales breathe air even though they live in the ocean.',
 'Penguins have wings adapted for swimming rather than flying.',
 'Sharks have skeletons made primarily of cartilage rather than bone.',
 'Frogs can absorb water through their skin.',
 'A spider has eight legs, while an insect has six.',
 'Coral reefs are built by colonies of tiny animals called coral polyps.',
 'The Pacific Ocean is the largest ocean on Earth.',
 'The Andes are the longest continental mountain range on Earth.',
 'Antarctica is the driest continent on average.',
 'Glaciers move slowly under their own weight.',
 'Beneath the ocean surface, the Mid-Atlantic Ridge is a boundary where tectonic plates move apart.',
 'Volcanic ash consists of tiny particles of rock and glass.',
 'Earthquakes release energy that travels through Earth as seismic waves.',
 'Sedimentary rocks can contain fossils of ancient organisms.',
 'A year on Earth is a little longer than 365 days, which is why calendars use leap years.',
 'The equator is halfway between the North and South Poles.',
 'The prime meridian is the reference line for zero degrees of longitude.',
 'A triangle has three sides and three interior angles.',
 'A dodecagon has twelve sides.',
 'The number zero is neither positive nor negative.',
 'Every even integer is divisible by two.',
 'A cube has six square faces and twelve edges.',
 'The circumference of a circle is its diameter multiplied by pi.',
 'Binary notation uses only the digits zero and one.',
 'A byte contains eight bits in modern computing.',
 'A solar panel converts light energy into electrical energy.',
 'An hour contains 3,600 seconds.'
].map(text=>({text,source:'Offline fact'}));
export const factKey=text=>String(text||'').trim().toLowerCase().replace(/\s+/g,' ').replace(/[.!?]+$/,'');
export function createPublicFacts({fetcher=globalThis.fetch,now=Date.now,refreshMs=5*60000,batchSize=8,maxOnline=192}={}){
 const online=new Map(),localKeys=new Set(fallbackFacts.map(f=>factKey(f.text)));
 let nextRefresh=0,updatedAt=0,inflight=null;
 const view=()=>({facts:[...online.values(),...fallbackFacts],updatedAt});
 async function refresh(){
  // Coalesce all households into a single capped refresh, including outages.
  if(inflight)return inflight;
  if(now()<nextRefresh)return view();
  nextRefresh=now()+refreshMs;
  inflight=(async()=>{
   const responses=await Promise.allSettled(Array.from({length:batchSize},async()=>{
    const response=await fetcher('https://uselessfacts.jsph.pl/api/v2/facts/random?language=en',{cache:'no-store',headers:{Accept:'application/json','Cache-Control':'no-cache'},signal:AbortSignal.timeout(8000)});
    if(!response.ok)return null;
    const item=await response.json();
    const text=typeof item?.text==='string'?item.text.trim().replace(/\s+/g,' '):'';
    return text.length>=25&&text.length<=230&&!/[<>]/.test(text)?{text,source:'Useless Facts'}:null;
   }));
   for(const response of responses){
    if(response.status!=='fulfilled'||!response.value)continue;
    const fact=response.value,key=factKey(fact.text);
    if(localKeys.has(key)||online.has(key))continue;
    online.set(key,fact);
    if(online.size>maxOnline)online.delete(online.keys().next().value);
    updatedAt=now();
   }
   return view();
  })().finally(()=>{inflight=null});
  return inflight;
 }
 return {load:refresh,view};
}
