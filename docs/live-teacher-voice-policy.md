# Mandatory voice provider policy — all grades and levels

One AI brain. Eleven grade profiles. Multiple languages. Individualized learning for every student.

Every live Qwen-generated Miss Julie response, and dynamic teacher conversation/feedback, must be synthesized by **Azure Speech TTS**, across KG to Class 10 and all levels. Sarvam STT and Qwen inference remain separate. Do not substitute Priya, Groq, other TTS providers, or browser speech for live AI responses. Preserve English/Hindi/Marathi language routing. Do not put personalized audio in shared caches.

Priya/S3 remains the existing fixed curriculum narration pipeline; existing reviewed narration and static fallback rules are unchanged. This change makes the generic CONVERSATION/FEEDBACK paths Azure-only and removes Python fallback from the KG feedback/continuation handlers. The existing Class 1/2 Azure-only paths and audio receipts are retained. If Azure is unavailable, return an error and allow retry of the saved teacher turn; do not fabricate audio completion.

Future streaming architecture must use Azure for each validated live speech segment. No other provider is permitted by configuration or fallback. This is provider policy, not an assertion of full-duplex voice implementation or live deployment. Browser call sites must label live responses CONVERSATION/FEEDBACK (or use the server-bound teacher session route); fixed LESSON requests are not live speech. Further end-to-end acceptance must verify provider headers and no client-side fallback for all enabled levels.
