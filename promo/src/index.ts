import React from 'react';
import { Composition, continueRender, delayRender, registerRoot, staticFile } from 'remotion';
import { LENGTH, Promo } from './Promo';

const fonts = delayRender('The fonts');
Promise.all([['Instrument Serif', 'serif'], ['Instrument Sans Variable', 'sans']].map(async ([name, file]) => {
  document.fonts.add(await new FontFace(name, `url(${staticFile(`${file}.woff2`)})`, name.includes('Sans') ? { weight: '400 700' } : {}).load());
})).then(() => continueRender(fonts));

registerRoot(() => React.createElement(Composition, { id: 'Promo', component: Promo, durationInFrames: LENGTH, fps: 30, width: 1920, height: 1080 }));
