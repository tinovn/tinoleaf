// Shop's own panel bundle: the Tinoleaf renderer plus the React components this app registers by name. The server
// draws one with an `app` block whose `component` is "shop.demo".
import { mount } from '@tinoleaf/renderer';
import '@tinoleaf/renderer/styles.css';
import { lazy } from 'react';

mount({
    blocks: {
        'shop.demo': lazy(() => import('./shift-note')),
    },
});
