/*
  LightDeck Console – Fork von Q Light Controller Plus (QLC+)
  ldcsparkle.js – RGB-Muster „Funkeln“

  Neue Datei für LightDeck Console, kein Bestandteil des originalen QLC+.
  Zufällig aufblitzende Lampen, die langsam verglühen – in der gewählten Farbe, in Regenbogenfarben oder weiß.

  Licensed under the Apache License, Version 2.0 (the "License");
  you may not use this file except in compliance with the License.
  You may obtain a copy of the License at

      http://www.apache.org/licenses/LICENSE-2.0.txt

  Unless required by applicable law or agreed to in writing, software
  distributed under the License is distributed on an "AS IS" BASIS,
  WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
  See the License for the specific language governing permissions and
  limitations under the License.
*/

// Development tool access
var testAlgo;

(function() {
  var algo = new Object;
  algo.apiVersion = 2;
  algo.name = "Funkeln";
  algo.author = "LightDeck Console";
  algo.acceptColors = 1;
  algo.properties = new Array();
  // ---- gemeinsame Teile (in jedes Muster kopiert, QLC+ lädt jedes Skript einzeln)
  var DIRS = ["links → rechts", "rechts → links", "oben → unten", "unten → oben", "Mitte → außen", "außen → Mitte", "Reihenfolge", "Reihenfolge rückwärts"];
  algo.dir = 0;
  algo.properties.push("name:dir|type:list|display:Richtung|values:" + DIRS.join(",") + "|write:setDir|read:getDir");
  algo.setDir = function(v) { var i = DIRS.indexOf(v); algo.dir = i < 0 ? 0 : i; };
  algo.getDir = function() { return DIRS[algo.dir]; };

  // Platz eines Feldes entlang der Richtung (0 … Länge-1) und die Länge
  function place(x, y, w, h) {
    var cx = (w - 1) / 2, cy = (h - 1) / 2, dMax = Math.sqrt(cx * cx + cy * cy);
    switch (algo.dir) {
      case 1: return { p: w - 1 - x, n: w };
      case 2: return { p: y, n: h };
      case 3: return { p: h - 1 - y, n: h };
      case 4: return { p: Math.sqrt((x - cx) * (x - cx) + (y - cy) * (y - cy)), n: Math.floor(dMax) + 1 };
      case 5: return { p: dMax - Math.sqrt((x - cx) * (x - cx) + (y - cy) * (y - cy)), n: Math.floor(dMax) + 1 };
      case 6: return { p: y * w + x, n: w * h };
      case 7: return { p: w * h - 1 - (y * w + x), n: w * h };
      default: return { p: x, n: w };
    }
  }
  function hsv(h, s, v) {
    h = ((h % 1) + 1) % 1;
    var i = Math.floor(h * 6), f = h * 6 - i, p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s), r, g, b;
    switch (i % 6) { case 0: r = v; g = t; b = p; break; case 1: r = q; g = v; b = p; break; case 2: r = p; g = v; b = t; break;
      case 3: r = p; g = q; b = v; break; case 4: r = t; g = p; b = v; break; default: r = v; g = p; b = q; }
    return (Math.round(r * 255) << 16) | (Math.round(g * 255) << 8) | Math.round(b * 255);
  }
  function mix(c1, c2, k) {
    var r = ((c1 >> 16) & 255) * (1 - k) + ((c2 >> 16) & 255) * k;
    var g = ((c1 >> 8) & 255) * (1 - k) + ((c2 >> 8) & 255) * k;
    var b = (c1 & 255) * (1 - k) + (c2 & 255) * k;
    return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b);
  }
  function scale(c, k) { return mix(0, c, Math.max(0, Math.min(1, k))); }
  function grid(w, h, fn) {
    var map = new Array(h);
    for (var y = 0; y < h; y++) { map[y] = new Array(w); for (var x = 0; x < w; x++) map[y][x] = fn(x, y); }
    return map;
  }
  function rangeProp(name, display, min, max, def) {
    algo[name] = def;
    algo.properties.push("name:" + name + "|type:range|display:" + display + "|values:" + min + "," + max + "|write:set_" + name + "|read:get_" + name);
    algo["set_" + name] = function(v) { var n = parseInt(v, 10); algo[name] = isNaN(n) ? def : Math.max(min, Math.min(max, n)); };
    algo["get_" + name] = function() { return algo[name]; };
  }
  function listProp(name, display, values, def) {
    algo[name] = def;
    algo.properties.push("name:" + name + "|type:list|display:" + display + "|values:" + values.join(",") + "|write:set_" + name + "|read:get_" + name);
    algo["set_" + name] = function(v) { var i = values.indexOf(v); algo[name] = i < 0 ? def : i; };
    algo["get_" + name] = function() { return values[algo[name]]; };
  }

  listProp("farbe", "Farben", ["gewählte Farbe", "Regenbogen", "Weiß"], 1);
  rangeProp("dichte", "Dichte in Prozent", 1, 100, 15);
  rangeProp("nachleuchten", "Nachleuchten (Schritte)", 0, 20, 6);
  // wie stark ein Funke ist: 100 = volle Farbe; weniger = schwächer (auch mit Mischart „Abziehen“: so viel wird weggenommen)
  rangeProp("staerke", "Stärke in Prozent", 1, 100, 100);
  var lvl = [], col = [];

  algo.rgbMap = function(width, height, rgb, step) {
    if (lvl.length !== height || (height && lvl[0].length !== width)) {
      lvl = []; col = [];
      for (var y = 0; y < height; y++) {
        var l = [], c = [];
        for (var x = 0; x < width; x++) { l.push(0); c.push(0); }
        lvl.push(l); col.push(c);
      }
    }
    var fade = 1 / (algo.nachleuchten + 1), chance = algo.dichte / 100 * 0.5;
    return grid(width, height, function(x, y) {
      lvl[y][x] = Math.max(0, lvl[y][x] - fade);
      if (lvl[y][x] === 0 && Math.random() < chance) {
        lvl[y][x] = 1;
        col[y][x] = algo.farbe === 1 ? hsv(Math.random(), 1, 1) : (algo.farbe === 2 ? 0xffffff : (rgb || 0xffffff));
      }
      return scale(col[y][x], lvl[y][x] * algo.staerke / 100);
    });
  };
  algo.rgbMapStepCount = function(width, height) { return 64; };

  // Development tool access
  testAlgo = algo;
  return algo;
})();
