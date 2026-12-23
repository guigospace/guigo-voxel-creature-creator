// builtin.js — tipos de criatura do pacote. Cada tipo é um arquivo desta pasta que exporta a sua definição.
import { registerCreatureType } from '../creature.js';
import { QUADRUPED } from './quadruped.js';

registerCreatureType('quadruped', QUADRUPED);
import { BIRD } from './bird.js';

registerCreatureType('bird', BIRD);
