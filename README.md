# Piano en casa

Web app para aprender piano: partitura que avanza, notas que caen sobre el teclado y reconocimiento de lo que tocás.

## Abrirla
Doble clic en `index.html` (Chrome o Edge). No hay que instalar ni compilar nada.
Para usar el micrófono o MIDI desde el celular tiene que estar publicada en una dirección `https`, por ejemplo con GitHub Pages.

## Modos
- **Practicar**: espera a que toques la nota correcta.
- **A tempo**: la música no se detiene; al final muestra cuántas notas acertaste.
- **Escuchar**: la app toca la pieza.
- **Libre**: tocás lo que quieras y se escribe la partitura.

## Archivos
- `js/songs.js`: las piezas, en notación ABC. Para sumar una, copiá una entrada.
- `js/music.js`: teoría, ABC, lectura de MIDI y notas a partitura.
- `js/audio.js`: sonido de piano sintetizado.
- `js/input.js`: micrófono, MIDI y teclado de la compu.
- `js/app.js`: pantalla y lógica de práctica.
- `vendor/`: [abcjs](https://www.abcjs.net) 6.5.2 (licencia MIT), dibuja las partituras.

## Límites conocidos
- Con micrófono, los acordes y las notas muy graves se reconocen de forma aproximada. Con cable MIDI es exacto.
- Safari en iPhone y iPad no admite MIDI.
