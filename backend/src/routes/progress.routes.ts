import { Router } from 'express'
import { ProgressController } from '../controllers/progress.controller'
import { authenticate, requireRole } from '../middleware/auth'
import { validate } from '../middleware/validate'
import { submitAttemptSchema } from '../schemas/activity.schema'
import { saveHomePracticeSchema } from '../schemas/homePractice.schema'
import { parseVoiceUpload } from '../middleware/voice-upload'
import { class1VolumeAttemptSchema, class1VolumeParamsSchema, class1VolumeVideoSchema } from '../schemas/class1-volume.schema'

const router = Router()

router.use(authenticate, requireRole('STUDENT'))
router.get('/recommendation', ProgressController.recommendation)
router.get('/class1/volumes', ProgressController.getClass1Volumes)
router.get('/class1/volumes/:volumeId', validate(class1VolumeParamsSchema), ProgressController.getClass1Volume)
router.post('/class1/volumes/:volumeId/video-completed', validate(class1VolumeVideoSchema), ProgressController.completeClass1VolumeVideo)
router.post('/class1/volumes/:volumeId/activities/:activityId/attempts', validate(class1VolumeAttemptSchema), ProgressController.submitClass1VolumeAttempt)
router.get('/classes/:classId', ProgressController.getForClass)
router.get('/home-practice/:unitKey', ProgressController.getHomePractice)
router.get('/home-practice/:unitKey/audio', ProgressController.getHomePracticeAudio)
router.put('/home-practice/:unitKey', parseVoiceUpload, validate(saveHomePracticeSchema), ProgressController.saveHomePractice)
router.post('/activities/:activityId/attempts', validate(submitAttemptSchema), ProgressController.submitAttempt)
router.post('/activities/:activityId/complete-local', validate(submitAttemptSchema.pick({ params: true }).extend({ body: submitAttemptSchema.shape.body.pick({ answer: true }) })), ProgressController.completeLocalActivity)

export default router
