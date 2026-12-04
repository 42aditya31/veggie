import { activityFixtures } from '@vp/admin-contracts/fixtures';
import { http, HttpResponse } from 'msw';

/** #90 for `dev:mock` and tests: the owner's morning feed (13 §9). */
export const activityHandlers = [
  http.get('*/api/admin/v1/activity', () => HttpResponse.json(activityFixtures.owner)),
];
