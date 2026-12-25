import { operations } from './vpp-operations.js'
import { credential, service, type Transport, ServiceError } from './service.js'
export { operations, ServiceError, type Transport }
export type Operation = keyof typeof operations
/** Use the sToken for one organizational unit. */
export function client(sToken: string, transport: Transport = fetch) {
  return service(
    'https://vpp.itunes.apple.com',
    operations,
    { authorization: 'Bearer ' + credential(sToken) },
    transport,
  )
}
