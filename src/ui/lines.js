// Every sentence of the race commentary (tv) and of the race engineer (radio), in Italian and English.
// Each one can be recorded: AP.lines.script lists them with the name of the clip.
(function () {
  // Priority: 4 interrupts, 3 waits its turn for a while, 2 only if there is room, 1 fills the silence.
  // Then the seconds before the same subject can come back, and its variants.
  const tv = {
    start: [4, 0,
      ["Si spengono le luci, partiti!", "It's lights out, and away they go!"],
      ["Via! Dodici monoposto si lanciano nelle strade di Ascoli!", "Go! Twelve cars charge into the streets of Ascoli!"]],
    early: [3, 0,
      ["Dopo le prime curve al comando c'è {team}.", "After the opening corners it's {team} in front."],
      ["La partenza premia {team}, davanti a tutti.", "What a start for {team}, leading the field."]],
    lead: [3, 8,
      ["{team} passa al comando!", "{team} takes the lead!"],
      ["Cambia il leader della gara, adesso è {team}!", "We have a new leader, and it's {team}!"]],
    second: [2, 10,
      ["{team} sale al secondo posto.", "{team} moves up to second."]],
    third: [2, 10,
      ["{team} è in zona podio!", "{team} is on for a podium!"]],
    gain: [2, 12,
      ["Guadagna una posizione {team}!", "{team} gains a place!"],
      ["Che manovra, {team} si prende la posizione!", "What a move, {team} takes the position!"]],
    lose: [2, 12,
      ["Perde una posizione {team}.", "{team} drops a place."],
      ["{team} deve cedere il passo.", "{team} has to give way."]],
    duel: [2, 30,
      ["{team} è in scia, può attaccare!", "{team} is right on the gearbox and ready to attack!"],
      ["{team} non molla, il duello è apertissimo.", "{team} won't back off, and this fight is wide open."]],
    fastest: [2, 20,
      ["Giro veloce di {team}!", "Fastest lap for {team}!"]],
    box: [2, 10,
      ["{team} rientra ai box.", "{team} is coming into the pits."],
      ["Sosta per {team}, meccanici pronti.", "{team} makes a stop, and the crew is ready."]],
    out: [4, 0,
      ["{team} è fuori! Gara finita.", "{team} is out! The race is over for them."],
      ["Che peccato, si ritira {team}.", "What a shame, {team} has to retire."]],
    red: [4, 0,
      ["Bandiera rossa! La sessione è sospesa.", "Red flag! The session has been stopped."]],
    restart: [4, 0,
      ["Si riparte!", "And we are racing again!"]],
    rain: [3, 60,
      ["Comincia a piovere su Ascoli!", "The rain is starting to fall on Ascoli!"],
      ["Arriva la pioggia, adesso cambia tutto.", "Here comes the rain, and that changes everything."]],
    dry: [2, 60,
      ["Ha smesso di piovere, la pista si asciugherà piano piano.", "The rain has stopped, and the track will slowly dry out."]],
    lap: [1, 20,
      ["Inizia un nuovo giro, con {team} al comando.", "Another lap begins, with {team} in the lead."]],
    last: [3, 0,
      ["Ultimo giro! {team} vede il traguardo.", "Final lap! {team} can almost see the flag."]],
    win: [4, 0,
      ["Bandiera a scacchi! {team} vince ad Ascoli!", "The chequered flag is out! {team} wins in Ascoli!"],
      ["È finita! La vittoria è di {team}!", "It's all over! Victory for {team}!"]],
    qualifying: [4, 0,
      ["Semaforo verde, iniziano le qualifiche.", "Green light, and qualifying is under way."]],
    pole: [3, 15,
      ["{team} ha il miglior tempo!", "{team} goes fastest!"],
      ["Pole provvisoria per {team}!", "Provisional pole for {team}!"]],
    flag: [4, 0,
      ["Bandiera a scacchi, le qualifiche sono finite.", "That's the chequered flag, and qualifying is over."]],
    tufilla: [1, 90,
      ["Giù verso Porta Tufilla, una delle discese più belle del circuito.", "Down towards Porta Tufilla, one of the great descents on this circuit."]],
    river: [1, 90,
      ["Si corre lungo il Tronto.", "Now they run along the river Tronto."]],
    mazzini: [1, 90,
      ["Corso Mazzini, tra i palazzi di travertino non c'è spazio per gli errori.", "Corso Mazzini, and between these travertine walls there is no room for mistakes."]],
    arringo: [1, 90,
      ["Piazza Arringo, sotto la cattedrale di Sant'Emidio.", "Piazza Arringo, right below the cathedral of Sant'Emidio."],
      ["Ecco Piazza Arringo, nel cuore della città delle cento torri.", "This is Piazza Arringo, in the heart of the city of a hundred towers."]],
  };
  const radio = {
    ready: [3, 0,
      ["Radio ok. Buona gara.", "Radio check. Have a good race."]],
    place: [2, 30,
      ["Sei {place}.", "You are {place}."]],
    drs: [2, 60,
      ["Sei sotto il secondo, hai il DRS.", "You are within a second. DRS is available."]],
    behind: [2, 45,
      ["Attento, ce l'hai alle spalle. Difenditi.", "Careful, he is right behind you. Defend."]],
    tyres: [3, 60,
      ["Gomme al limite, pensiamo alla sosta.", "The tyres are finished. Think about a stop."]],
    clouds: [3, 90,
      ["Radar aggiornato, sta arrivando la pioggia.", "Radar update. Rain is on the way."]],
    wets: [3, 60,
      ["La pista è bagnata, rientra per le gomme da pioggia.", "The track is wet. Box for wet tyres."]],
    slicks: [3, 60,
      ["La pista si asciuga, è il momento delle slick.", "The track is drying. It's time for slicks."]],
    yellow: [3, 20,
      ["Bandiera gialla, rallenta. Niente sorpassi.", "Yellow flag, slow down. No overtaking."]],
    blue: [3, 20,
      ["Bandiera blu, lascia passare.", "Blue flag, let him through."]],
    penalty: [3, 10,
      ["Abbiamo preso una penalità.", "We have a time penalty."]],
    limits: [2, 20,
      ["Attento ai limiti della pista.", "Watch the track limits."]],
    damage: [3, 30,
      ["Abbiamo un danno. Valuta la sosta.", "We have damage. Consider a stop."]],
    last: [3, 0,
      ["Ultimo giro, dai tutto.", "Last lap, give it everything."]],
    won: [4, 0,
      ["Hai vinto! Grandissimo!", "You won! What a drive!"]],
    podium: [4, 0,
      ["È podio! Bravissimo!", "That's a podium! Brilliant job!"]],
    done: [4, 0,
      ["Bandiera a scacchi. Bel lavoro, porta l'auto ai box.", "Chequered flag. Good job, bring the car home."]],
    best: [3, 0,
      ["Miglior giro! Continua così.", "That's your best lap! Keep it up."]],
    invalid: [2, 20,
      ["Giro annullato, riprova.", "Lap deleted. Go again."]],
    minutes: [3, 0,
      ["Mancano due minuti alla fine.", "Two minutes left."]],
  };
  const places = [["primo", "first"], ["secondo", "second"], ["terzo", "third"], ["quarto", "fourth"], ["quinto", "fifth"],
    ["sesto", "sixth"], ["settimo", "seventh"], ["ottavo", "eighth"], ["nono", "ninth"], ["decimo", "tenth"],
    ["undicesimo", "eleventh"], ["dodicesimo", "twelfth"]];
  const channels = { tv, radio };
  const lang = (language) => +(language === "en");
  const variants = (channel, key) => channels[channel][key].length - 2;
  // One sentence, with the name of its clip. who is the sestiere from 0 to 5, or the place from 1 to 12.
  function line(language, channel, key, variant, who) {
    const pair = channels[channel][key][2 + variant], open = /\{(team|place)\}/.exec(pair[0])?.[1];
    const name = !open ? "" : open === "team" ? AP.teams[who].name : places[who - 1][lang(language)];
    return { id: [channel, key, variant, ...(open ? [who] : [])].join("-"), channel, text: pair[lang(language)].replace("{" + open + "}", name) };
  }
  // Everything to record for one language.
  function script(language) {
    const all = [];
    for (const channel in channels) for (const key in channels[channel])
      for (let i = 0; i < variants(channel, key); i++) {
        const source = channels[channel][key][2 + i][0];
        const who = source.includes("{team}") ? AP.teams.map((_, t) => t) : source.includes("{place}") ? places.map((_, n) => n + 1) : [null];
        for (const w of who) all.push(line(language, channel, key, i, w));
      }
    return all;
  }
  // A language becomes true when all its clips are in public/assets/voice. Until then the device reads the text.
  const recorded = { it: false, en: false };
  AP.lines = { channels, variants, line, script, recorded };
})();
