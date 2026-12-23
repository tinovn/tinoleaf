import { tinoleafVite } from '@tinoleaf/renderer/vite';
import { defineConfig } from 'vite';

export default defineConfig(tinoleafVite({ entry: 'src/main.tsx' }));
