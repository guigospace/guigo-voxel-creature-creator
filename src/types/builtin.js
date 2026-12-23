// builtin.js — tipos de criatura do pacote. Cada tipo é um arquivo desta pasta que exporta a sua definição.
import { registerCreatureType } from '../creature.js';
import { QUADRUPED } from './quadruped.js';
import { DRAGON } from './dragon.js';
import { BIRD } from './bird.js';
import { SERPENT } from './serpent.js';
import { OCTOPUS } from './octopus.js';

registerCreatureType('quadruped', QUADRUPED);
registerCreatureType('dragon', DRAGON);
registerCreatureType('bird', BIRD);
registerCreatureType('serpent', SERPENT);
registerCreatureType('octopus', OCTOPUS);
