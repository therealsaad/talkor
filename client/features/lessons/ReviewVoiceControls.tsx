'use client'

type ReviewVoiceControlsProps={
 locale:'en'|'hi'|'mr'
 voice:{reviewProgressive:boolean;canInterrupt:boolean;acousticEnabled:boolean;toggleAcoustic:()=>void;interrupt:()=>void}
}

/** Shared optional-support controls. The default approved lesson UI is unchanged,
 * and mandatory teaching/assessment audio never exposes interruption. */
export function ReviewVoiceControls({locale,voice}:ReviewVoiceControlsProps){
 if(!voice.reviewProgressive)return null
 const labels={en:['Interrupt and speak','Voice interruption'],hi:['बोलना शुरू करें','आवाज़ से रोकें'],mr:['बोलायला सुरुवात करा','आवाजाने थांबवा']}[locale]
 return <>
  {voice.canInterrupt&&<button type="button" onClick={voice.interrupt}>{labels[0]}</button>}
  {process.env.NEXT_PUBLIC_TALKORA_ACOUSTIC_BARGE_IN_ENABLED==='true'&&<button type="button" aria-pressed={voice.acousticEnabled} onClick={voice.toggleAcoustic}>{labels[1]}</button>}
 </>
}
