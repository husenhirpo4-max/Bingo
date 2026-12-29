// Shared look and sound for every page
(() => {
const css = document.createElement("style");
css.textContent = `
:root{color-scheme:dark;--bg:#160a35;--ink:#fff;--tile:#2b1760;--hot:#ff2e93;--daub:#ff2e93;--gold:#ffd23f}
html{background:radial-gradient(circle at 50% 0,#4a1d96,#160a35 60%) fixed #160a35}
body{background:none!important}
h1{font-size:2.4rem;color:var(--gold);text-shadow:0 0 18px #ff2e93}
a{color:var(--gold)}
button,input,select{border-color:#8b5cf6!important;border-radius:999px!important;font-weight:700}
button{box-shadow:0 4px 0 #0b0420;transition:transform .08s}
button:active{transform:translateY(3px);box-shadow:none}
#card button{border-radius:50%!important;background:radial-gradient(circle at 35% 30%,#4c2a9e,#22104f)}
#card button.on{background:radial-gradient(circle at 35% 30%,#ff8ac4,#d10f6c);box-shadow:0 0 14px #ff2e93}
#head span{color:var(--gold);text-shadow:0 0 12px var(--gold)}
#ball{width:8rem;height:8rem;margin:.5rem auto;border-radius:50%;display:grid;place-items:center;font-size:2rem;color:#22104f;background:radial-gradient(circle at 35% 30%,#fff,#ffd23f 45%,#e08600)}
.pop{animation:pop .5s}
@keyframes pop{0%{transform:scale(.3) rotate(-90deg)}70%{transform:scale(1.15)}}
.bit{position:fixed;top:-12px;width:9px;height:14px;pointer-events:none;animation:fall 2s ease-in forwards}
@keyframes fall{to{transform:translateY(105vh) rotate(720deg)}}
@media(prefers-reduced-motion:reduce){.pop,.bit{animation:none}.bit{display:none}}`;
document.head.append(css);

let ac, muted = false;
const tone = (f, at = 0, len = .12, type = "triangle", to = f) => {
  if (muted || !ac) return;
  const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + at;
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  o.frequency.exponentialRampToValueAtTime(to, t + len);
  g.gain.setValueAtTime(.15, t);
  g.gain.exponentialRampToValueAtTime(.001, t + len);
  o.connect(g).connect(ac.destination);
  o.start(t);
  o.stop(t + len);
};
const FX = window.FX = {
  click: () => tone(600, 0, .05),
  call: () => { tone(880); tone(1320, .12, .2); },
  spin: () => { for (let i = 0; i < 20; i++) tone(300 + (i % 4) * 90, i * i * .005, .04, "square"); },
  launch: () => tone(120, 0, 1.2, "sawtooth", 900),
  lose: () => tone(300, 0, .6, "sawtooth", 60),
  win: () => {
    [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, i * .1, .25));
    for (let i = 0; i < 60; i++) {
      const b = document.createElement("i");
      b.className = "bit";
      b.style.cssText = `left:${Math.random() * 100}vw;background:hsl(${Math.random() * 360} 95% 60%);animation-delay:${Math.random() * .5}s`;
      document.body.append(b);
      setTimeout(() => b.remove(), 2600);
    }
  },
};
addEventListener("pointerdown", () => {
  ac ||= new (window.AudioContext || window.webkitAudioContext)();
  ac.resume();
});
addEventListener("click", (e) => { if (e.target.closest("button")) FX.click(); });

const m = document.createElement("button");
m.textContent = "🔊 Sound on";
m.onclick = () => { muted = !muted; m.textContent = muted ? "🔇 Sound off" : "🔊 Sound on"; };
document.querySelector("h1").after(m);

// Bingo: react to new numbers and winners
const watch = (id, fn) => {
  const el = document.getElementById(id);
  if (!el) return;
  let old = el.textContent;
  new MutationObserver(() => {
    if (el.textContent !== old) { old = el.textContent; fn(el); }
  }).observe(el, { childList: true });
};
watch("ball", (el) => {
  el.classList.remove("pop"); void el.offsetWidth; el.classList.add("pop");
  if (el.textContent !== "Ready") FX.call();
});
watch("status", (el) => { if (el.textContent.endsWith(" won!")) FX.win(); });
})();

// Phone layout and a link to the friends games
(() => {
const css = document.createElement("style");
css.textContent = `
*{box-sizing:border-box}
body{width:100%;max-width:26rem;overflow-x:hidden;padding:max(.75rem,env(safe-area-inset-top)) .75rem max(1.5rem,env(safe-area-inset-bottom))!important}
h1{font-size:clamp(1.6rem,8vw,2.4rem);margin:.5rem 0}
button,input,select{min-height:44px;max-width:100%;font-size:1rem;touch-action:manipulation}
#card button{min-height:0;min-width:0;font-size:clamp(1rem,5vw,1.4rem)!important}
nav{display:grid;grid-template-columns:1fr 1fr}
section{padding:.75rem!important}
li{overflow-wrap:anywhere;padding:.2rem}`;
document.head.append(css);
if (location.pathname.startsWith("/friends")) return;
const a = document.createElement("a");
a.href = "/friends.html";
a.textContent = "Bet with friends";
a.style.cssText = "display:block;padding:.6rem";
document.querySelector("h1").after(a);
})();

// One game menu, tidy full-width controls, phone number field
(() => {
const css = document.createElement("style");
css.textContent = `
#menu,#game{display:flex;flex-direction:column;gap:.6rem}
#menu input,#menu button,#menu p,#game>button,#game>select,#game>input,#gameMenu,h1+button{width:100%;margin:0}
#menu br{display:none}
#picks{display:flex;gap:.4rem}
#picks button{flex:1;margin:0}
#gameMenu{margin:.4rem 0}
section button,section select,section input{width:100%;margin:.3rem 0}
canvas{height:auto}
#disc{width:min(16rem,70vw);height:min(16rem,70vw)}
#reels span{width:28%!important}`;
document.head.append(css);

const path = location.pathname;
const casino = path.startsWith("/casino");
document.querySelectorAll('a[href="/"],a[href^="/casino"],a[href^="/friends"]').forEach((a) =>
  (a.parentElement.tagName === "P" ? a.parentElement : a).remove());

const menu = document.createElement("select");
menu.id = "gameMenu";
menu.setAttribute("aria-label", "Choose a game");
[["/", "Bingo"], ["/friends.html", "Bet with friends (play coins)"], ["/casino.html#rocket", "Rocket"],
 ["/casino.html#slots", "Slots"], ["/casino.html#roulette", "Roulette"], ["/casino.html#dice", "Dice"]]
  .forEach(([v, t]) => menu.add(new Option(t, v)));
document.querySelector("h1").after(menu);

const show = () => {
  const g = location.hash.slice(1) || "rocket";
  const button = document.querySelector(`nav [data-g="${g}"]`);
  if (button) { button.click(); menu.value = "/casino.html#" + g; }
};
if (casino) {
  document.querySelector("nav").hidden = true;
  document.querySelector("nav").style.display = "none";
  addEventListener("hashchange", show);
  // wait for the page's own script to attach its handlers
  addEventListener("DOMContentLoaded", show);
} else menu.value = path.startsWith("/friends") ? "/friends.html" : "/";
menu.onchange = () => location.assign(menu.value);

const name = document.getElementById("name");
if (!name) return;
const phone = document.createElement("input");
Object.assign(phone, { type: "tel", inputMode: "numeric", maxLength: 10, placeholder: "Phone: 0912345678" });
phone.setAttribute("aria-label", "Phone number");
try { phone.value = localStorage.getItem("phone") || ""; } catch {}
name.after(phone);
document.addEventListener("click", (e) => {
  if (!["create", "join"].includes(e.target.id)) return;
  if (!/^09\d{8}$/.test(phone.value)) {
    e.stopPropagation();
    document.getElementById("status").textContent = "Enter a phone number like 0912345678.";
    return;
  }
  try { localStorage.setItem("phone", phone.value); } catch {}
}, true);
})();

// Unified premium red, white and black visual identity across every game.
(() => {
const css = document.createElement("style");
css.textContent = `
:root{color-scheme:dark;--ink:#fff;--tile:#171717;--hot:#e50914;--daub:#e50914;--gold:#fff}
html{background:radial-gradient(ellipse at 50% 0,#3a080b 0%,#171717 48%,#050505 100%) fixed #050505;color:#fff}
body{color:#fff!important}
h1{color:#fff;text-shadow:0 3px 18px #e5091488}
a{color:#ff5a60}
button,input,select{border:1px solid #e50914!important;border-radius:14px!important;background:linear-gradient(145deg,#242424,#101010)!important;color:#fff!important;box-shadow:0 3px 0 #65070b,0 8px 20px #0008}
button:focus-visible,input:focus-visible,select:focus-visible{outline:3px solid #fff;outline-offset:2px}
#create,#join,#solo,#bet,#play,#call,#spin,#launch,#roll,#bingo,#cash,#refill{background:linear-gradient(135deg,#ff343d,#b9000a)!important;color:#fff!important;border:1px solid #ff7378!important}
button[aria-pressed=true],#picker button[aria-pressed=true]{background:linear-gradient(145deg,#fff,#d9d9d9)!important;color:#111!important;border-color:#fff!important}
#card button{background:radial-gradient(circle at 32% 25%,#555,#171717 70%)!important;color:#fff!important;border:1px solid #e50914!important}
#card button.on{background:radial-gradient(circle at 32% 25%,#ff7378,#bd0009 72%)!important;color:#fff!important;box-shadow:0 0 18px #e5091499}
#head span{color:#fff;text-shadow:0 0 12px #e50914}
#ball{color:#111!important;background:radial-gradient(circle at 32% 25%,#fff,#ddd 58%,#888)!important;border:2px solid #e50914}
section,#result:not(:empty),#list:not(:empty){background:#ffffff0d;border:1px solid #e5091488!important;border-radius:18px;box-shadow:0 12px 30px #0008;padding:.7rem}
#picker{display:grid;grid-template-columns:repeat(5,1fr);gap:.35rem;max-height:16rem;overflow-y:auto}
#picker button{min-width:0;padding:0}
#picker button:disabled{opacity:.3;text-decoration:line-through}
#disc{border:5px solid #fff;box-shadow:0 0 0 4px #e50914,0 12px 30px #000}
#cartelaTag{background:linear-gradient(135deg,#fff,#ddd)!important;color:#111!important;border:2px solid #e50914!important}
#info{display:none!important}
`;
document.head.append(css);
const o = document.querySelector('#gameMenu option[value="/friends.html"]');
if (o) o.text = "15 games (solo or friends)";
})();

// Every game by name in the dropdown
import("/games.js").then(({ GAMES }) => {
  const menu = document.getElementById("gameMenu");
  const old = menu.querySelector('option[value="/friends.html"]');
  const group = (label, items) => {
    const g = document.createElement("optgroup");
    g.label = label;
    items.forEach(([v, t]) => g.append(new Option(t, v)));
    return g;
  };
  old.replaceWith(group("15 games: solo or friends",
    Object.entries(GAMES).map(([k, x]) => ["/friends.html#" + k, x.name])));
  menu.add(new Option("🐍 Snake", "/snake.html"), 1);
  const sync = () => {
    const p = location.pathname, h = location.hash;
    if (p.startsWith("/snake")) menu.value = "/snake.html";
    else if (p.startsWith("/friends")) menu.value = "/friends.html" + (h || "#coin");
    else if (p.startsWith("/casino")) menu.value = "/casino.html" + (h || "#rocket");
    else menu.value = "/";
  };
  sync();
  addEventListener("hashchange", sync);
  document.getElementById("type")?.addEventListener("change", (e) => (menu.value = "/friends.html#" + e.target.value));
});
