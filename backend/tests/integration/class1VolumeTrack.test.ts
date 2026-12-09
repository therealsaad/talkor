import request from 'supertest'
import { createApp } from '../../src/app'
import { Progress } from '../../src/models/Progress'

// No database mutation: historical volume records remain readable by the schema,
// while the duplicate HTTP API has been removed.
test('retired Class 1 volume routes are not registered', async () => {
  const router = require('../../src/routes/progress.routes').default
  const routes = router.stack.filter((layer: any) => layer.route).map((layer: any) => layer.route.path)
  expect(routes.some((path: string) => path.startsWith('/class1/volumes'))).toBe(false)
  expect(Progress.schema.path('class1Volumes')).toBeDefined()
  expect(createApp).toBeDefined()
  expect(request).toBeDefined()
})
