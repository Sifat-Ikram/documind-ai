import { createObserveModule } from '@nestjs/observe';

/**
 * NestJS Observe (https://observe.nestjs.com) captures traces, errors, logs and
 * runtime metrics straight from Nest's own request lifecycle, so no provider
 * has to be wired by hand.
 *
 * Credentials come from the environment (`OBSERVE_APP_KEY`,
 * `OBSERVE_APP_SECRET`). Without them nothing is sent anywhere and the module
 * stays inert, which is why local development and an unconfigured deployment
 * behave exactly as before.
 */
export const { ObserveModule, ObserveInstrument } = createObserveModule();
