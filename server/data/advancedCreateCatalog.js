import config from './advancedCreateConfig.json' with { type: 'json' };
import creditBands from './advancedCreateCreditBands.json' with { type: 'json' };

/** Catalog plus the duration price table. creditBands is not an output. */
export const advancedCreateCatalog = { ...config, creditBands };
