process.env.NODE_ENV = 'test'
process.env.JWT_SECRET = process.env.JWT_SECRET ?? 'test-secret-do-not-use-in-prod'
process.env.AI_PROVIDER = 'mock'
process.env.KG_LEVEL7_STUDENT_ENABLED = 'false'
