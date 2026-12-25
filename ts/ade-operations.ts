// Code generated from Apple Device Management. DO NOT EDIT.
export const operations = {
  activationLockDevices: {
    method: 'POST',
    path: '/device/activationlock',
    body: true,
  },
  deviceDetails: { method: 'POST', path: '/devices', body: true },
  fetchDevices: { method: 'POST', path: '/server/devices', body: true },
  syncDevices: { method: 'POST', path: '/devices/sync', body: true },
  disownDevices: { method: 'POST', path: '/devices/disown', body: true },
  getReplacementDetails: {
    method: 'GET',
    path: '/device/replacementDetails',
    body: false,
  },
  getBetaEnrollmentTokens: {
    method: 'GET',
    path: '/os-beta-enrollment/tokens',
    body: false,
  },
  defineProfile: { method: 'POST', path: '/profile', body: true },
  fetchProfile: { method: 'GET', path: '/profile', body: false },
  assignProfile: { method: 'POST', path: '/profile/devices', body: true },
  clearDeviceProfile: {
    method: 'DELETE',
    path: '/profile/devices',
    body: true,
  },
  assignAccountDrivenEnrollmentProfile: {
    method: 'POST',
    path: '/account-driven-enrollment/profile',
    body: true,
  },
  fetchAccountDrivenEnrollmentProfile: {
    method: 'GET',
    path: '/account-driven-enrollment/profile',
    body: false,
  },
  removeAccountDrivenEnrollmentProfile: {
    method: 'DELETE',
    path: '/account-driven-enrollment/profile',
    body: false,
  },
  getAccount: { method: 'GET', path: '/account', body: false },
} as const
for (const op of Object.values(operations)) Object.freeze(op)
Object.freeze(operations)
