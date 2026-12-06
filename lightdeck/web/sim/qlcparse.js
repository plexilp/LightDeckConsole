// Parser für die Antwort der QLC+-Web-API – wird von Browser (sources.js) und Server (lib/qlcpoll.js) genutzt.
/** Parser für die Antwort – erkennt automatisch 3 Felder (QLC+ 4.12) oder 4 Felder (neuere Versionen) pro Kanal. */
export function parseChannelsValues(msg) {
  const parts = msg.split('|').slice(2);
  const out = new Uint8Array(512);
  if (parts.length < 2) return out;
  const first = parseInt(parts[0], 10);
  let stride;
  // Bei 4 Feldern steht an Position 3 das Override-Flag (0/1), nie die nächste Kanalnummer (≥ 2)
  if (parseInt(parts[3], 10) === first + 1) stride = 3;
  else stride = 4;
  for (let i = 0; i + 1 < parts.length; i += stride) {
    const ch = parseInt(parts[i], 10), val = parseInt(parts[i + 1], 10);
    if (ch >= 1 && ch <= 512 && Number.isFinite(val)) out[ch - 1] = val;
  }
  return out;
}
