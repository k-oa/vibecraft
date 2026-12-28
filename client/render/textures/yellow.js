// Recessed instrument faces in a common brass frame.
export function paintYellow(each) {
  const gold = '#ffc32d', shine = '#fff298', shadow = '#a76222';
  const bezel = '#3c4057', panel = '#24263b', steel = '#848ca1';
  function tile(name, draw) {
    each('yellow_' + name, (x, y) => {
      const edge = Math.min(x, y, 15 - x, 15 - y);
      if (!edge) return bezel;
      if (edge === 1) return x === 1 || y === 1 ? gold : shadow;
      if ((x === 2 || x === 13) && (y === 2 || y === 13)) return steel;
      return draw(x, y, Math.hypot(x - 7.5, y - 7.5)) || panel;
    });
  }
  tile('battery', (x, y) => {
    if (y === 3 && x >= 6 && x <= 9) return steel;
    if (x < 4 || x > 11 || y < 4 || y > 12) return;
    if (x === 4 || x === 11 || y === 4 || y === 12) return steel;
    return y % 3 ? gold : shadow;
  });
  tile('solar', (x, y) => x % 4 === 3 || y % 4 === 3 ? steel : x + y < 13 ? '#517cb2' : '#324672');
  tile('dial', (x, y, r) => {
    if (r > 5.5) return;
    if (r > 4.5) return steel;
    if (Math.abs(x + y - 15) <= 1 && x >= 7) return shine;
    return r < 3.6 ? gold : shadow;
  });
  tile('motor', (x, y, r) => r < 2 ? steel : r < 3 ? panel : r < 5 ? gold : r < 6 ? bezel : null);
  for (const lit of [false, true]) {
    tile(lit ? 'lamp_on' : 'lamp', (x, y, r) => {
      if (r > 5.7) return;
      if (r > 4.6) return lit ? gold : shadow;
      return x + y < 13 ? (lit ? '#ffffed' : '#d6ac62') : (lit ? shine : '#896638');
    });
  }
  each('yellow_cable', (x, y) => {
    const d = Math.min(Math.abs(x - 7.5), Math.abs(y - 7.5));
    if (Math.hypot(x - 7.5, y - 7.5) < 3) return shine;
    return d < 1 ? shine : d < 2 ? gold : d < 3 ? shadow : d < 4 ? panel : bezel;
  });
}
