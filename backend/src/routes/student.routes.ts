import { Router } from 'express'
import { learningTimeController } from '../controllers/learning-time.controller'
import { StudentController } from '../controllers/student.controller'
import { authenticate, requireRole } from '../middleware/auth'
import { validate } from '../middleware/validate'
import { createStudentSchema, updateStudentSchema, listStudentsQuerySchema, updateStudentAvatarSchema, confirmPinResetSchema, repairPinSchema } from '../schemas/student.schema'

import { pinRepairSchoolLimiter, pinRepairStudentLimiter } from '../middleware/rateLimit'

const router = Router()

// Student self-service routes (role: STUDENT) — identity is always derived from the token.
router.post('/me/learning-time', authenticate, requireRole('STUDENT'), learningTimeController)
router.get('/me', authenticate, requireRole('STUDENT'), StudentController.myProfile)
router.patch('/me/avatar', authenticate, requireRole('STUDENT'), validate(updateStudentAvatarSchema), StudentController.updateMyAvatar)
router.get('/me/progress', authenticate, requireRole('STUDENT'), StudentController.myProgress)
router.get('/me/curriculum', authenticate, requireRole('STUDENT'), StudentController.myCurriculum)
router.get('/me/curriculum/current', authenticate, requireRole('STUDENT'), StudentController.myCurrentCurriculum)
router.get('/me/next-lesson', authenticate, requireRole('STUDENT'), StudentController.nextLesson)
router.get('/me/lessons/:lessonId', authenticate, requireRole('STUDENT'), StudentController.myLesson)

// School/teacher CRUD over students in their own school.
router.use(authenticate, requireRole('SCHOOL_ADMIN', 'TEACHER'))
router.get('/', validate(listStudentsQuerySchema), StudentController.list)
router.post('/', validate(createStudentSchema), StudentController.create)
router.get('/:id/home-practice/:unitKey/audio', StudentController.homePracticeAudio)
router.get('/pin-recovery', requireRole('SCHOOL_ADMIN'), StudentController.pinRecoveryQueue)
router.get('/:id/pin-health', requireRole('SCHOOL_ADMIN'), StudentController.pinHealth)
router.get('/:id', StudentController.get)
router.patch('/:id', validate(updateStudentSchema), StudentController.update)
router.delete('/:id', StudentController.remove)
router.post('/:id/deactivate', StudentController.deactivate)
router.post('/:id/reset-code', validate(confirmPinResetSchema), StudentController.resetCode)
router.post('/:id/repair-pin', requireRole('SCHOOL_ADMIN'), pinRepairSchoolLimiter, pinRepairStudentLimiter, validate(repairPinSchema), StudentController.repairPin)
router.patch('/:id/kg-alphabet-pilot', requireRole('SCHOOL_ADMIN'), StudentController.setKGAlphabetPilot)
router.patch('/:id/kg-level6-release', requireRole('SCHOOL_ADMIN'), StudentController.setKGLevel6Release)

export default router
