// builtin.js — tipos de criatura do pacote. Cada tipo é um arquivo desta pasta que exporta a sua definição.
import { registerCreatureType } from '../creature.js';
import { QUADRUPED } from './quadruped.js';
import { OCTOPUS } from './octopus.js';

registerCreatureType('quadruped', QUADRUPED);
registerCreatureType('octopus', OCTOPUS);
