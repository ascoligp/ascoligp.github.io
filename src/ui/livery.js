// The cover has two enamel colours. Recover diffuse pigment separately
// from light reflected in the clear coat, carbon, glass and wet stone.
(function () {
  const canvas=document.getElementById("teamCover");
  let selected, painted, source;
  const channels=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);
  const clamp=x=>Math.min(1,Math.max(0,x));
  // Legacy browsers or a missing variant can still use the original.
  function fallback(team) {
    if(!source) {
      source=new Image();
      source.onload=()=>fallback(selected);
      source.onerror=()=>{ source=null; selected=null; };
      source.src="assets/grid.png";
      return;
    }
    if (!source.naturalWidth || painted===team) return;
    const c=canvas.getContext("2d",{willReadFrequently:true});
    c.drawImage(source,0,0);
    const pixels=c.getImageData(580,510,970,355), rgb=pixels.data;
    const base=channels(team.color), accent=channels(team.accent);
    for(let i=0;i<rgb.length;i+=4) {
      const x=580+(i/4)%970, y=510+Math.floor(i/3880);
      const r=rgb[i],g=rgb[i+1],b=rgb[i+2];
      const blue=b>r;
      if (blue) {
        if(y<538 && x<1200 || y<580 && x<1100 || y<703 && x<1010) continue;
      } else {
        if((x-1256)**2/88**2+(y-718)**2/100**2<1 && b>0.5*g ||
          y<548 && (x<1207 || x>1260+(y-514)*1.6) ||
          y<608 && (x<1108 || x>1325+(y-548)*1.1) ||
          y<620 && x<1026 || y<791 && x<818 ||
          y<728 && x<970-(y-644)*1.1 || x>1474 ||
          y>731 && x>1350 || y>811 && x>1280) continue;
      }
      const pigment=blue ? b-Math.max(r,g) : r-Math.max(g,b);
      const mask=clamp((pigment-5)/19)*(blue ? 1 : clamp((b+12-0.58*g)/10));
      if(!mask) continue;
      const paint=blue ? accent : base;
      const light=blue ? r : g;
      const energy=(blue ? b : r)-light;
      for(let j=0;j<3;j++) {
        const reflection=light+(j===0 && !blue ? Math.max(0,g-b)*0.45 : 0);
        rgb[i+j]+=mask*(reflection+energy*paint[j]-rgb[i+j]);
      }
    }
    c.putImageData(pixels,580,510);
    painted=team;
  }
  AP.paintCover=team=>{
    if(selected===team) return;
    selected=team;
    if(painted===team) return;
    const image=new Image();
    image.fetchPriority="high";
    image.decoding="async";
    image.onload=()=>{
      // A late response must not replace a more recent selection.
      if(selected!==team) return;
      canvas.getContext("2d").drawImage(image,0,0);
      painted=team;
    };
    image.onerror=()=>{ if(selected===team) fallback(team); };
    image.src="assets/covers/"+AP.teams.indexOf(team)+".webp";
  };
})();
