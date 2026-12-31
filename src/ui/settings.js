// Markup of the settings panel. The rows only name an action of game.js:
// saving, translating and applying the values stay with the game.
(function () {
  "use strict";
  const pressed = (on) => ' aria-pressed="' + !!on + '"';
  const label = (title, note) => "<div><b>" + title + "</b>" + (note ? "<small>" + note + "</small>" : "") + "</div>";
  // One value out of a list written as [icon, name, note], as in the dialogs of the main menu.
  const pick = ([key, title, choices], value) =>
    '<div class="cfg-row">' + label(title, choices[value]?.[2]) +
    '<div class="segments" role="group" aria-label="' + title + '">' +
    choices.map(([, name], i) => '<button data-act="choice" data-keyname="' + key + '" data-val="' + i + '"' +
      pressed(i === value) + ">" + name + "</button>").join("") + "</div></div>";
  const toggle = (act, title, note, on) =>
    '<button class="cfg-row cfg-line" data-act="' + act + '"' + pressed(on) + ">" + label(title, note) + '<i class="switch"></i></button>';
  const step = (act, title, text, less, more, atMin, atMax) =>
    '<div class="cfg-row cfg-line">' + label(title) + '<div class="segments cfg-step">' +
    '<button data-act="' + act + '" data-val="-1" aria-label="' + less + '"' + (atMin ? " disabled" : "") + ">−</button>" +
    "<output>" + text + "</output>" +
    '<button data-act="' + act + '" data-val="1" aria-label="' + more + '"' + (atMax ? " disabled" : "") + ">+</button></div></div>";
  // Any other action, with the current value on the right.
  const link = (act, title, value) =>
    '<button class="cfg-row cfg-line" data-act="' + act + '">' + label(title) + "<span>" + value + "</span></button>";
  const section = (title, rows) => "<section><h3>" + title + "</h3>" + rows.filter(Boolean).join("") + "</section>";
  AP.settingsPanel = { pick, toggle, step, link, section };
})();
