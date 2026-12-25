// Code generated from Apple Device Management. DO NOT EDIT.
export const operations = {
  setClientConfig: {
    method: 'POST',
    path: '/mdm/v2/client/config',
    body: true,
  },
  serviceConfig: { method: 'GET', path: '/mdm/v2/service/config', body: false },
  getAssets: { method: 'GET', path: '/mdm/v2/assets', body: false },
  associateAssets: {
    method: 'POST',
    path: '/mdm/v2/assets/associate',
    body: true,
  },
  disassociateAssets: {
    method: 'POST',
    path: '/mdm/v2/assets/disassociate',
    body: true,
  },
  revokeAssets: { method: 'POST', path: '/mdm/v2/assets/revoke', body: true },
  getAssignments: { method: 'GET', path: '/mdm/v2/assignments', body: false },
  enableSubscriptions: {
    method: 'POST',
    path: '/mdm/v2/subscriptions/enable',
    body: false,
  },
  disableSubscriptions: {
    method: 'POST',
    path: '/mdm/v2/subscriptions/disable',
    body: false,
  },
  getSubscriptions: {
    method: 'GET',
    path: '/mdm/v2/subscriptions',
    body: false,
  },
  getSubscriptionAssignments: {
    method: 'GET',
    path: '/mdm/v2/subscriptions/assignments',
    body: false,
  },
  associateSubscriptions: {
    method: 'POST',
    path: '/mdm/v2/subscriptions/associate',
    body: true,
  },
  disassociateSubscriptions: {
    method: 'POST',
    path: '/mdm/v2/subscriptions/disassociate',
    body: true,
  },
  getSubscriptionAdministrators: {
    method: 'GET',
    path: '/mdm/v2/subscriptions/admins',
    body: false,
  },
  addSubscriptionAdministrators: {
    method: 'POST',
    path: '/mdm/v2/subscriptions/admins/add',
    body: true,
  },
  removeSubscriptionAdministrators: {
    method: 'POST',
    path: '/mdm/v2/subscriptions/admins/remove',
    body: true,
  },
  getUsers: { method: 'GET', path: '/mdm/v2/users', body: false },
  createUsers: { method: 'POST', path: '/mdm/v2/users/create', body: true },
  updateUsers: { method: 'POST', path: '/mdm/v2/users/update', body: true },
  retireUsers: { method: 'POST', path: '/mdm/v2/users/retire', body: true },
  eventStatus: { method: 'GET', path: '/mdm/v2/status', body: false },
  getClientConfig: {
    method: 'GET',
    path: '/mdm/v2/client/config',
    body: false,
  },
} as const
for (const op of Object.values(operations)) Object.freeze(op)
Object.freeze(operations)
