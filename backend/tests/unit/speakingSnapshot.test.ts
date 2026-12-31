import { speakingSnapshot } from '../../src/scripts/speaking-snapshot'

const target = {
  database: 'test', srvHost: 'cluster.example.com', replicaSet: 'rs0',
  members: ['a:27017', 'b:27017'], host: 'a', port: 27017,
}
const snapshot = (changes: Partial<typeof target> = {}, mediaHash = 'original') =>
  speakingSnapshot({ ...target, ...changes }, 'class4-parallel-r1', [{ grade: 4 }],
    [{ number: 1 }], [{ title: 'My Favourite Things' }], [{ action: 'add', mediaHash }])

test('replica selection and discovery order do not change the speaking approval', () => {
  const other = { host: 'b', members: [...target.members].reverse() }
  expect(snapshot(other)).toBe(snapshot())
  expect(snapshot({ ...other, srvHost: undefined })).toBe(snapshot({ srvHost: undefined }))
})

test('Class 2 binds the manifest and activities while Class 6 retains its teaching-only scope', () => {
  const class2 = (host: string, revision: string, required: boolean) =>
    speakingSnapshot({ ...target, host }, 'class2-sequence-r1', [{ revision }], [], [], [], [{ required }])
  const reviewed = class2('a', 'r1', true)
  expect(class2('b', 'r1', true)).toBe(reviewed)
  expect(class2('a', 'r2', true)).not.toBe(reviewed)
  expect(class2('a', 'r1', false)).not.toBe(reviewed)
  const teaching = 'class6-teaching-only-r1'
  expect(speakingSnapshot(target, teaching, [], [], [], [])).toBe(
    speakingSnapshot({ ...target, host: 'b' }, teaching, [], [], [], []))
  expect(speakingSnapshot(target, teaching, [], [], [], [])).not.toBe(
    speakingSnapshot(target, 'class6-full', [], [], [], []))
})

test('approval remains bound to the cluster, replica set, database and release content', () => {
  expect(snapshot({ srvHost: 'other.example.com' })).not.toBe(snapshot())
  expect(snapshot({ replicaSet: 'rs1' })).not.toBe(snapshot())
  expect(snapshot({ database: 'other' })).not.toBe(snapshot())
  expect(snapshot({}, 'changed')).not.toBe(snapshot())
  const standalone = { srvHost: undefined, replicaSet: undefined, members: undefined }
  expect(snapshot({ ...standalone, port: 27018 })).not.toBe(snapshot(standalone))
})
