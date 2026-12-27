// One cover plate. The car's red paint channel carries the highlights
// and reflections used by all six liveries. Leave the piazza untouched.
(function () {
  const canvas=document.getElementById("teamCover");
  const source=new Image();
  let selected, painted;
  function paint(team) {
    selected=team;
    if (!source.naturalWidth || painted===team) return;
    const c=canvas.getContext("2d",{willReadFrequently:true});
    c.drawImage(source,0,0);
    const pixels=c.getImageData(580,510,970,355), rgb=pixels.data;
    const channels=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
    const base=channels(team.color), accent=channels(team.accent);
    for(let i=0;i<rgb.length;i+=4) {
      const x=580+(i/4)%970, y=510+Math.floor(i/3880);
      if (y<588 && (x<1108 || x>1360 && x<1500) ||
          y<612 && x>=1184 && x<1247 || y<618 && x<1026 ||
          y<714 && x<905 || y>745 && x>1320 || y>809 && x>1280) continue;
      const r=rgb[i],g=rgb[i+1],b=rgb[i+2];
      const pigment=Math.max(0,r-Math.max(g,b));
      if (pigment<6) continue;
      const mask=Math.min(1,Math.max(0,(pigment-6)/23))*Math.min(1,Math.max(0,(b+12-g*0.68)/18));
      const trim=x<824 || y>822 || x>1176 && x<1280 && y>729 ||
        x>1260 && y<606 || y>625 && y<641 && x>1335;
      const color=trim ? accent : base;
      const light=(g+b)*0.5;
      for(let j=0;j<3;j++) rgb[i+j]+=mask*(light+pigment*color[j]/246-rgb[i+j]);
    }
    c.putImageData(pixels,580,510);
    // A continuous, number-free team band follows the nose perspective.
    const band=new Path2D("M926 699 L967 661 L1057 660 L1010 701 Z");
    const enamel=c.createLinearGradient(968,658,975,704);
    enamel.addColorStop(0,team.color);
    enamel.addColorStop(0.08,team.accent);
    enamel.addColorStop(0.13,team.accent);
    enamel.addColorStop(0.14,team.color);
    enamel.addColorStop(0.82,team.color);
    enamel.addColorStop(0.84,team.accent);
    enamel.addColorStop(0.92,team.accent);
    enamel.addColorStop(1,team.color);
    c.fillStyle=enamel;
    c.fill(band);
    const shine=c.createLinearGradient(948,664,1027,690);
    shine.addColorStop(0,"#ffe2d585");
    shine.addColorStop(0.56,"#fbd0c528");
    shine.addColorStop(1,"#00000066");
    c.fillStyle=shine;
    c.fill(band);
    painted=team;
  }
  source.onload=()=>paint(selected || AP.teams[0]);
  source.src="assets/grid.png";
  AP.paintCover=paint;
})();
