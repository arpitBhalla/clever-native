import { requireNativeModule } from 'expo';
import type { Core } from '../../clever/renderer';

export default requireNativeModule<Core>('CleverCore');
