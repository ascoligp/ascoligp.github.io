// Local race control. Incident positions wrap at the timing line, but
// deciding who is being lapped requires unwrapped race distances.
(function (AP) {
  function suspend(run) {
    // Capture the last known order before anyone moves to a bay.
    const order=run.order().filter(p=>p.retired==null && !run.gone(p));
    run.red={remaining:9, order, compound:run.player.compound, staged:false};
    for (const p of run.cars) {
      p.drs=p.flap=0;
      p.choosing=false;
      if (p.retired!=null) p.out=true;
    }
    run.pitRequest=false;
    run.flag="red";
  }

  function tickSuspension(run,dt) {
    const red=run.red;
    if (run.race) run.t+=dt;
    red.remaining-=dt;
    if (!red.staged && red.remaining<=3) {
      run.stageRestart(red.order,red.compound);
      red.staged=true;
    }
    if (red.remaining>1e-8) return;
    run.red=null;
    run.nextReview=run.t;
    run.greenUntil=run.t+2;
    run.flag="green";
    for (const p of red.order) {
      p.lapStart=p===run.player ? run.time : run.t;
      p.reaction=run.t+(p===run.player ? 0 : 0.06+0.03*(p.id%5));
    }
  }

  function blueTarget(run,p,road) {
    if (p.retired!=null) return null;
    const L=run.tr.L;
    let closest=null, distance=Infinity;
    for (const b of road) {
      if (b===p || b.retired!=null || b.v<6) continue;
      if (run.race ? b.s-p.s<L/2 : b.inLap || b.outLap || !(p.inLap || p.outLap)) continue;
      const gap=AP.gap(b,p,L);
      if (gap>0 && gap<distance && gap<1.2*b.v && (b.v>p.v || p.blue===b)) {
        closest=b;
        distance=gap;
      }
    }
    return closest;
  }

  function review(run) {
    const {player,cars,tr,t}=run;
    if (run.net || !run.cfg.mode || player.retired!=null || run.finished || t<run.nextReview) return;
    run.nextReview=t+0.1;
    const road=cars.filter(p=>p.pit<0 && !run.gone(p) && !p.merging);
    const hazards=road.filter(p=>p.retired!=null || t<p.cautionUntil ||
      (p.v<4 && Math.abs(p.yaw)>0.85 && p.travel>10));
    // A major wreck or two disabled cars at the same spot require recovery.
    // Once the leader has finished there is no grid to restart.
    const blocked=hazards.some(p=>p.retired!=null && (p.broke?.speed>=34 ||
      hazards.some(b=>b!==p && b.retired!=null && Math.abs(AP.gap(p,b,tr.L))<14) ||
      (p.stopped!=null && t-p.stopped>1 && tr.at(p.s).w<3.4)));
    if (blocked && !cars.some(p=>p.finish) && (!run.qualifying || t<600)) {
      suspend(run);
      return;
    }
    const previous=player.yellow;
    for (const p of cars) {
      let yellow=0;
      if (p.pit<0 && !run.gone(p)) for (const b of hazards) {
        const d=AP.gap(p,b,tr.L);
        if (b!==p && d>=-24 && d<=150)
          yellow=Math.max(yellow,b.retired!=null || b.v<4 ? 2 : 1);
      }
      p.yellow=yellow;
      if (yellow) {
        p.drs=p.commit=0;
        if (run.qualifying && yellow===2 && !p.outLap && !p.inLap) p.invalidLap=true;
      }
      const blue=yellow || p.pit>=0 || p.merging || run.gone(p) ? null : blueTarget(run,p,road);
      if (p===player && p.blue!==blue) {
        run.blocking=0;
        run.bluePenalised=false;
      }
      p.blue=blue;
    }
    if (previous && !player.yellow) run.greenUntil=t+2;
    run.flag=player.yellow ? "yellow" : player.blue ? "blue" : t<run.greenUntil ? "green" : "";
    if (player.invalidLap) run.invalid=true;
    if (player.yellow) {
      // Only a completed pass of a moving competitor counts. A disabled
      // car or a car leaving the track can still be passed safely.
      for (const b of road) {
        const d=AP.gap(player,b,tr.L);
        if (previous && b.aheadUnderYellow && d< -2.7 && d> -30 && b.v>5 &&
            b.retired==null && !hazards.includes(b)) {
          if (run.race) {
            run.penalty+=5;
            run.flagPenalty=t;
          } else run.invalid=true;
          b.aheadUnderYellow=false;
        }
        if (!previous || d>2.7 || d< -30 || b.v<=5)
          b.aheadUnderYellow=d>2.7 && d<=150 && b.v>5;
      }
    }
    // Count only prolonged blocking on a straight where yielding is safe.
    if (player.blue && run.race && !run.bluePenalised &&
        Math.abs(tr.at(player.s).k)<0.012 && Math.abs(player.lat-player.blue.lat)<2.1 &&
        player.throttle>0.75) {
      run.blocking=(run.blocking||0)+0.1;
      if (run.blocking>=5) {
        run.penalty+=5;
        run.flagPenalty=t;
        run.bluePenalised=true;
      }
    }
  }

  // Gameplay speed targets, not fixed limits prescribed by the FIA.
  const cautionSpeed=(level,pace)=>level===2 ? Math.min(20,0.64*pace) : Math.min(32,0.82*pace);
  AP.flags={review,tickSuspension,cautionSpeed};
})(AP);
