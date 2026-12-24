// Biblioteca de piezas. Todas son de dominio público, en notación ABC.
// r = mano derecha, l = mano izquierda. Los arreglos son propios y sencillos.
{
  const oom = { C: 'C, [E,G,] G,, [E,G,]', F: 'F, [A,C] C, [A,C]', G: 'G,, [F,B,] D, [F,B,]', D: 'D, [^F,A,] D, [^F,A,]' };

  // Preludio de Bach: cada compás es un acorde de cinco notas arpegiado dos veces.
  const bach = [
    'C E G c e', 'C D A d f', 'B, D G d f', 'C E G c e', 'C E A e a', 'C D ^F A d', 'B, D G d g',
    'B, C E G c', 'A, C E G c', 'D, A, D ^F c', 'G, B, D G B', 'G, _B, E G ^c', 'F, A, D A d',
    'F, _A, D F B', 'E, G, C G c', 'E, F, A, C F', 'D, F, A, C F', 'G,, D, G, B, F', 'C, E, G, C E',
  ].map(b => b.split(' '));

  window.SONGS = [
    { id: 'escala', title: 'Escala de Do', by: 'Ejercicio', level: 1, meter: '4/4', unit: '1/4', q: '1/4=80', key: 'C',
      r: 'C D E F | G A B c | c B A G | F E D C |]',
      l: 'C, D, E, F, | G, A, B, C | C B, A, G, | F, E, D, C, |]' },

    { id: 'estrellita', title: 'Estrellita, ¿dónde estás?', by: 'Tradicional', level: 1, meter: '4/4', unit: '1/4', q: '1/4=96', key: 'C',
      r: 'C C G G | A A G2 | F F E E | D D C2 | G G F F | E E D2 | G G F F | E E D2 | C C G G | A A G2 | F F E E | D D C2 |]',
      l: 'C,2 E,2 | F,2 E,2 | D,2 C,2 | G,,2 C,2 | E,2 D,2 | C,2 G,,2 | E,2 D,2 | C,2 G,,2 | C,2 E,2 | F,2 E,2 | D,2 C,2 | G,,2 C,2 |]' },

    { id: 'alegria', title: 'Himno a la alegría', by: 'L. van Beethoven', level: 1, meter: '4/4', unit: '1/4', q: '1/4=108', key: 'C',
      r: 'E E F G | G F E D | C C D E | E3/2 D/2 D2 | E E F G | G F E D | C C D E | D3/2 C/2 C2 | D D E C | D E/2F/2 E C | D E/2F/2 E D | C D G,2 | E E F G | G F E D | C C D E | D3/2 C/2 C2 |]',
      l: '[C,G,]4 | [B,,G,]4 | [C,G,]4 | [G,,G,]4 | [C,G,]4 | [B,,G,]4 | [C,G,]4 | [G,,G,]2 [C,G,]2 | [G,,G,]2 [C,G,]2 | [G,,G,]2 [C,G,]2 | [G,,G,]2 [C,G,]2 | [A,,E,] [D,^F,] G,,2 | [C,G,]4 | [B,,G,]4 | [C,G,]4 | [G,,G,]2 [C,G,]2 |]' },

    { id: 'cumple', title: 'Cumpleaños feliz', by: 'Tradicional', level: 1, meter: '3/4', unit: '1/8', q: '1/4=100', key: 'F',
      r: 'C3/2C/2 | D2 C2 F2 | E4 C3/2C/2 | D2 C2 G2 | F4 C3/2C/2 | c2 A2 F2 | E2 D2 B3/2B/2 | A2 F2 G2 | F4 |]',
      l: 'z2 | [F,A,]6 | [C,B,]6 | [C,B,]6 | [F,A,]6 | [F,A,]6 | [B,,F,]6 | [C,A,]4 [C,B,]2 | [F,A,]4 |]' },

    { id: 'noche', title: 'Noche de paz', by: 'F. X. Gruber', level: 2, meter: '6/8', unit: '1/8', q: '3/8=44', key: 'C',
      r: 'G3/2A/2G E3 | G3/2A/2G E3 | d2d B3 | c2c G3 | A2A c3/2B/2A | G3/2A/2G E3 | A2A c3/2B/2A | G3/2A/2G E3 | d2d f3/2d/2B | c3 e3 | c3/2G/2E G3/2F/2D | C6 |]',
      l: 'C,3 [E,G,]3 | C,3 [E,G,]3 | G,,3 [D,F,]3 | C,3 [E,G,]3 | F,3 [A,C]3 | C,3 [E,G,]3 | F,3 [A,C]3 | C,3 [E,G,]3 | G,,3 [D,F,]3 | C,3 [E,G,]3 | [C,G,]3 [G,,F,]3 | [C,E,]6 |]' },

    { id: 'jingle', title: 'Jingle Bells (estribillo)', by: 'J. Pierpont', level: 2, meter: '4/4', unit: '1/4', q: '1/4=138', key: 'C',
      r: 'E E E2 | E E E2 | E G C3/2D/2 | E4 | F F F3/2F/2 | F E E E/2E/2 | E D D E | D2 G2 | E E E2 | E E E2 | E G C3/2D/2 | E4 | F F F3/2F/2 | F E E E/2E/2 | G G F D | C4 |]',
      l: 'CCCCFCDGCCCCFCG'.split('').map(c => oom[c]).join(' | ') + ' | [C,G,]4 |]' },

    { id: 'minueto', title: 'Minueto en Sol', by: 'C. Petzold', level: 3, meter: '3/4', unit: '1/8', q: '1/4=112', key: 'G',
      r: 'd2 GABc | d2 G2 G2 | e2 cdef | g2 G2 G2 | c2 dcBA | B2 cBAG | F2 GABG | A6 | d2 GABc | d2 G2 G2 | e2 cdef | g2 G2 G2 | c2 dcBA | B2 cBAG | A2 BAGF | G6 |]',
      l: '[G,B,D]4 A,2 | B,6 | C6 | B,6 | A,6 | G,6 | D2 B,2 G,2 | D2 D,CB,A, | B,4 A,2 | G,2 B,2 G,2 | C6 | B,2 CB,A,G, | A,4 F,2 | G,4 B,2 | C2 D2 D,2 | G,4 G,,2 |]' },

    { id: 'elisa', title: 'Para Elisa (tema, simplificado)', by: 'L. van Beethoven', level: 3, meter: '3/8', unit: '1/16', q: '1/8=126', key: 'Am',
      r: 'e^d | e^deB=dc | A2 zCEA | B2 zE^GB | c2 zEe^d | e^deB=dc | A2 zCEA | B2 zEcB | A2 zBcd | e3Gfe | d3Fed | c3Edc | B2 zEe^d | e^deB=dc | A2 zCEA | B2 zE^GB | c2 zEe^d | e^deB=dc | A2 zCEA | B2 zEcB | A4 |]',
      l: 'z2 | z6 | A,,E,A, z3 | E,,E,^G, z3 | A,,E,A, z3 | z6 | A,,E,A, z3 | E,,E,^G, z3 | A,,E,A, z3 | C,G,C z3 | G,,G,B, z3 | A,,E,A, z3 | E,,E, z4 | z6 | A,,E,A, z3 | E,,E,^G, z3 | A,,E,A, z3 | z6 | A,,E,A, z3 | E,,E,^G, z3 | A,,E,A, z |]' },

    { id: 'preludio', title: 'Preludio en Do (comienzo)', by: 'J. S. Bach', level: 3, meter: '4/4', unit: '1/16', q: '1/4=66', key: 'C',
      r: bach.map(([, , x, y, z]) => `z2 ${x}${y} ${z}${x}${y}${z}`).map(h => `${h} ${h}`).join(' | ') + ' |]',
      l: bach.map(([a, b]) => `${a}${b}7 ${a}${b}7`).join(' | ') + ' |]' },
  ].map(s => ({ ...s, abc:
`X:1
T:${s.title}
C:${s.by}
M:${s.meter}
L:${s.unit}
Q:${s.q}
%%score {R L}
V:R clef=treble
V:L clef=bass
K:${s.key}
V:R
${s.r}
V:L
${s.l}` }));
}
