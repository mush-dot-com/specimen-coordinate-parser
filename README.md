# specimen-coordinate-parser

[日本語](README.ja.md)

Extract coordinate candidates from specimen labels.

## Install and use

```sh
npm install https://github.com/mush-dot-com/specimen-coordinate-parser/archive/refs/tags/v0.1.0.tar.gz
```

```js
import { parseCoordinates } from 'specimen-coordinate-parser';
console.log(parseCoordinates('12°30′ N 145°15′ W'));
```

Check axis order and conflicting signs before use. No geocoding or datum conversion.

[TypeScript](index.d.ts) · [ESM](examples/basic.mjs)

## Development

Run from the repository root with Node.js. No build or external dependencies required.

```sh
npm test
node examples/basic.mjs
```

[MIT](LICENSE)
