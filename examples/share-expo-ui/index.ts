import { registerRootComponent } from 'expo';
import App from './App';

// Android share activities reuse the host's Release bundle, so the host
// registers the RN-backed target too.
import './targets/share-expo-ui';

registerRootComponent(App);
