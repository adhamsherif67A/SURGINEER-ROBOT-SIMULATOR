import React from 'react';
import { Composition, registerRoot } from 'remotion';
import { LENGTH, Promo } from './Promo';

registerRoot(() => React.createElement(Composition, { id: 'Promo', component: Promo, defaultProps: { music: true }, durationInFrames: LENGTH, fps: 30, width: 1920, height: 1080 }));
