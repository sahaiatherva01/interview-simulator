// Frontend Logic for IntervAI Simulator

// State Variables
let resumeFile = null;
let resumeId = null;
let sessionId = null;
let currentQuestionId = null;
let currentQuestionText = "";
let questionCount = 0;
const targetQuestionLimit = 10; // Target count of main questions

let isRecording = false;
let recognition = null;
let silenceTimer = null;
let finalTranscript = "";

// Voice Synthesis State
let availableVoices = [];
let selectedVoice = null;
const VOICE_PREFERENCE = "female"; // Single fixed interviewer voice sent to backend

// Request Guards & Retry Handlers
let isProcessingSetup = false;
let isProcessingAnswer = false;
let isProcessingEnd = false;
let pendingRetryAction = null;

document.addEventListener("DOMContentLoaded", () => {
    initApp();
});

function initApp() {
    setupScreenTransitions();
    setupFileUpload();
    setupVoiceConfiguration();
    setupSpeechRecognition();
    setupInterviewControls();
    setupErrorHandlers();
}

function setupErrorHandlers() {
    document.getElementById("error-retry-btn").addEventListener("click", () => {
        document.getElementById("error-overlay").classList.add("hidden");
        if (pendingRetryAction) {
            const action = pendingRetryAction;
            pendingRetryAction = null;
            action();
        }
    });
}

function showErrorOverlay(title, message, retryCallback) {
    document.getElementById("error-title").innerText = title;
    document.getElementById("error-desc").innerText = message;
    pendingRetryAction = retryCallback;
    
    const retryBtn = document.getElementById("error-retry-btn");
    if (retryCallback) {
        retryBtn.classList.remove("hidden");
    } else {
        retryBtn.classList.add("hidden");
    }
    
    document.getElementById("error-overlay").classList.remove("hidden");
}

function handleApiError(error, retryCallback) {
    let title = "Service Error";
    let message = error.message || "An unexpected error occurred.";
    let showRetry = true;

    // Check code or message to categorize correctly
    const code = error.code || "";
    
    if (code === "AI_RATE_LIMITED") {
        title = "AI Service Unavailable";
        message = "Intervia couldn't reach the AI service right now.";
    } else if (code === "AI_QUOTA_EXCEEDED") {
        title = "AI Limit Reached";
        message = "Intervia AI is temporarily unavailable because the AI request limit has been reached. Your interview progress has been saved. Please try again shortly.";
    } else if (code === "SUPABASE_NOT_CONFIGURED") {
        title = "Server Configuration Issue";
        message = "The application is missing a required configuration. Please check the environment configuration.";
        showRetry = false;
    } else if (code === "SUPABASE_AUTH_ERROR") {
        title = "Database Authentication Failed";
        message = "Intervia could not authenticate with the database. Please verify your SUPABASE_KEY in .env.";
        showRetry = false;
    } else if (code === "STORAGE_PERMISSION_ERROR") {
        title = "Resume Storage Unavailable";
        message = "Intervia could not upload your resume. The storage bucket permissions may be restricted.";
        showRetry = false;
    } else if (code === "DATABASE_PERMISSION_ERROR") {
        title = "Database Access Denied";
        message = "Intervia is not authorized to write interview records. Please check database policy permissions.";
        showRetry = false;
    } else if (code === "SUPABASE_SERVICE_ERROR" || code === "DATABASE_ERROR") {
        title = "Database Service Temporarily Unavailable";
        message = "Intervia couldn't access your interview data right now. Your current progress has not been discarded.";
    } else if (code === "AI_CONFIG_ERROR") {
        title = "Server Configuration Issue";
        message = "The application is missing a required configuration. Please check the environment configuration.";
        showRetry = false;
    } else if (code === "NETWORK_ERROR" || message.toLowerCase().includes("fetch") || message.toLowerCase().includes("network") || message.toLowerCase().includes("failed to fetch")) {
        title = "Connection Lost";
        message = "Unable to reach the service. Check your connection and try again.";
    } else if (code === "SERVER_ERROR") {
        title = "AI Service Unavailable";
        message = "The AI service is temporarily unavailable. Please try again.";
    } else {
        // Fallback string-based checks
        const msgLower = message.toLowerCase();
        if (msgLower.includes("supabase is not configured") || msgLower.includes("supabase_not_configured")) {
            title = "Server Configuration Issue";
            message = "The application is missing a required database configuration. Please check the environment configuration.";
            showRetry = false;
        } else if (msgLower.includes("supabase authentication failed") || msgLower.includes("database authentication failed") || msgLower.includes("supabase_auth_error")) {
            title = "Database Authentication Failed";
            message = "Intervia could not authenticate with the database. Please verify your SUPABASE_KEY in .env.";
            showRetry = false;
        } else if (msgLower.includes("supabase is not initialized") || msgLower.includes("supabase client is not initialized") || msgLower.includes("supabase_not_initialized")) {
            title = "Database Authentication Failed";
            message = "Database client is not initialized. Please verify your SUPABASE_KEY in .env.";
            showRetry = false;
        } else if (msgLower.includes("storage access denied") || msgLower.includes("storage_permission_error") || msgLower.includes("bucket")) {
            title = "Resume Storage Unavailable";
            message = "Intervia could not upload your resume. The storage bucket permissions may be restricted.";
            showRetry = false;
        } else if (msgLower.includes("access denied") || msgLower.includes("row-level security") || msgLower.includes("rls") || msgLower.includes("policy") || msgLower.includes("database_permission_error")) {
            title = "Database Access Denied";
            message = "Intervia is not authorized to write interview records. Please check database policy permissions.";
            showRetry = false;
        } else if (msgLower.includes("api key") || msgLower.includes("config_error") || msgLower.includes("configuration issue") || msgLower.includes("config")) {
            title = "Server Configuration Issue";
            message = "The application is missing a required configuration. Please check the environment configuration.";
            showRetry = false;
        } else if (msgLower.includes("quota")) {
            title = "AI Limit Reached";
            message = "Intervia AI is temporarily unavailable because the AI request limit has been reached. Your interview progress has been saved. Please try again shortly.";
            showRetry = true;
        } else if (msgLower.includes("rate") || msgLower.includes("busy") || msgLower.includes("429")) {
            title = "AI Service Unavailable";
            message = "Intervia couldn't reach the AI service right now.";
            showRetry = true;
        } else if (msgLower.includes("database") || msgLower.includes("supabase") || msgLower.includes("postgrest")) {
            title = "Database Service Temporarily Unavailable";
            message = "Intervia couldn't access your interview data right now. Your current progress has not been discarded.";
            showRetry = true;
        }
    }

    showErrorOverlay(title, message, showRetry ? retryCallback : null);
}

async function checkResponse(res, defaultMsg) {
    if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        const errorObj = new Error(err.message || err.error || defaultMsg);
        errorObj.code = err.error;
        throw errorObj;
    }
}




// ==========================================
// SCREEN TRANSITIONS
// ==========================================
function showScreen(screenId) {
    document.querySelectorAll(".screen").forEach(screen => {
        screen.classList.remove("active");
    });
    const targetScreen = document.getElementById(screenId);
    if (targetScreen) {
        targetScreen.classList.add("active");
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }
}

function setupScreenTransitions() {
    // Restart Button (from Report screen back to Setup)
    document.getElementById("restart-btn").addEventListener("click", () => {
        // Reset all states
        resumeFile = null;
        resumeId = null;
        sessionId = null;
        currentQuestionId = null;
        currentQuestionText = "";
        questionCount = 0;
        finalTranscript = "";
        
        // Reset upload UI
        document.getElementById("file-details").classList.add("hidden");
        document.querySelector(".drop-zone-content").classList.remove("hidden");
        document.getElementById("start-btn").disabled = true;
        document.getElementById("upload-status").classList.add("hidden");
        document.getElementById("file-input").value = "";
        document.getElementById("target-role").value = "";
        
        // Clear transcript UI
        document.getElementById("transcript-text").innerText = "";
        document.getElementById("transcript-placeholder").classList.remove("hidden");
        
        showScreen("setup-screen");
    });
}

// ==========================================
// FILE UPLOAD HANDLERS
// ==========================================
function setupFileUpload() {
    const dropZone = document.getElementById("drop-zone");
    const fileInput = document.getElementById("file-input");
    const removeBtn = document.getElementById("remove-file-btn");
    const startBtn = document.getElementById("start-btn");

    // Clicking drop zone triggers input click
    dropZone.addEventListener("click", (e) => {
        // Avoid triggering click when clicking the remove button
        if (e.target.closest("#remove-file-btn")) return;
        fileInput.click();
    });

    fileInput.addEventListener("change", (e) => {
        handleFiles(e.target.files);
    });

    // Drag-and-drop support
    ["dragenter", "dragover"].forEach(eventName => {
        dropZone.addEventListener(eventName, (e) => {
            e.preventDefault();
            e.stopPropagation();
            dropZone.classList.add("dragover");
        }, false);
    });

    ["dragleave", "drop"].forEach(eventName => {
        dropZone.addEventListener(eventName, (e) => {
            e.preventDefault();
            e.stopPropagation();
            dropZone.classList.remove("dragover");
        }, false);
    });

    dropZone.addEventListener("drop", (e) => {
        handleFiles(e.dataTransfer.files);
    });

    // Remove file button
    removeBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        resumeFile = null;
        fileInput.value = "";
        document.getElementById("file-details").classList.add("hidden");
        document.querySelector(".drop-zone-content").classList.remove("hidden");
        startBtn.disabled = true;
        
        const statusMsg = document.getElementById("upload-status");
        statusMsg.classList.add("hidden");
    });
}

function handleFiles(files) {
    const statusMsg = document.getElementById("upload-status");
    const startBtn = document.getElementById("start-btn");
    
    if (files.length === 0) return;
    
    const file = files[0];
    
    // Validate file type
    if (file.type !== "application/pdf" && !file.name.endsWith(".pdf")) {
        showStatus("Only PDF resume files are supported for MVP.", "error");
        startBtn.disabled = true;
        return;
    }

    // Save state
    resumeFile = file;
    
    // Update UI
    document.getElementById("file-name").innerText = file.name;
    document.getElementById("file-size").innerText = formatBytes(file.size);
    document.getElementById("file-details").classList.remove("hidden");
    document.querySelector(".drop-zone-content").classList.add("hidden");
    
    showStatus("Resume loaded successfully. You are ready to start.", "success");
    startBtn.disabled = false;
}

function showStatus(msg, type) {
    const statusMsg = document.getElementById("upload-status");
    statusMsg.innerText = msg;
    statusMsg.className = "status-msg " + type;
    statusMsg.classList.remove("hidden");
}

function formatBytes(bytes, decimals = 2) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const dm = decimals < 0 ? 0 : decimals;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
}

// ==========================================
// VOICE / TEXT-TO-SPEECH (TTS) CONFIG
// ==========================================
function setupVoiceConfiguration() {
    const testVoiceBtn = document.getElementById("test-voice-btn");

    // Asynchronously load system voices
    loadVoices();
    if (window.speechSynthesis.onvoiceschanged !== undefined) {
        window.speechSynthesis.onvoiceschanged = loadVoices;
    }

    // Test speech synthesis greeting with the single fixed interviewer voice
    testVoiceBtn.addEventListener("click", () => {
        const greetingText = "Hello! I'm your Intervia AI interviewer. I'll be conducting your interview today. I'm reviewing your resume right now.";
        speakTTS(greetingText);
    });
}

function loadVoices() {
    availableVoices = window.speechSynthesis.getVoices();
    selectFixedVoice();
}

function selectFixedVoice() {
    if (availableVoices.length === 0) return;

    // Single fixed interviewer voice — prefers a natural-sounding English voice
    const pattern = /samantha|zira|microsoft zira|google uk english female|english (united states) female/i;

    let matched = availableVoices.find(v => pattern.test(v.name.toLowerCase()) && v.lang.startsWith("en"));

    if (!matched) {
        matched = availableVoices.find(v => v.name.toLowerCase().includes("female") || v.name.toLowerCase().includes("zira") || v.name.toLowerCase().includes("samantha"));
    }

    // Absolute fallback
    if (!matched) {
        matched = availableVoices.find(v => v.lang.startsWith("en")) || availableVoices[0];
    }

    selectedVoice = matched;
    console.log("Selected voice:", selectedVoice ? selectedVoice.name : "None");
}

function speakTTS(text, onEndCallback = null) {
    // Cancel any active speaking
    window.speechSynthesis.cancel();
    
    if (!text) return;
    
    const utterance = new SpeechSynthesisUtterance(text);
    if (selectedVoice) {
        utterance.voice = selectedVoice;
    }
    
    // Set animations when speaking
    const avatarContainer = document.querySelector(".interviewer-avatar-container");
    const soundWave = document.getElementById("tts-sound-wave");
    const badgeText = document.getElementById("status-badge-text");

    utterance.onstart = () => {
        if (avatarContainer) avatarContainer.classList.add("speaking");
        if (soundWave) soundWave.classList.remove("hidden");
        if (badgeText) badgeText.innerText = "Interviewer Speaking";
    };

    utterance.onend = () => {
        if (avatarContainer) avatarContainer.classList.remove("speaking");
        if (soundWave) soundWave.classList.add("hidden");
        if (badgeText) badgeText.innerText = "Interviewer Active";
        
        if (onEndCallback) {
            onEndCallback();
        }
    };

    utterance.onerror = (e) => {
        console.error("Speech Synthesis Error:", e);
        if (avatarContainer) avatarContainer.classList.remove("speaking");
        if (soundWave) soundWave.classList.add("hidden");
        
        if (onEndCallback) {
            onEndCallback();
        }
    };

    window.speechSynthesis.speak(utterance);
}

// ==========================================
// SPEECH-TO-TEXT (STT) RECOGNITION
// ==========================================
function setupSpeechRecognition() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    
    if (!SpeechRecognition) {
        console.warn("Web SpeechRecognition API not supported in this browser.");
        document.getElementById("audio-input-status-text").innerText = "STT is not supported in this browser (Use Chrome/Safari)";
        return;
    }

    recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = "en-US";

    recognition.onstart = () => {
        isRecording = true;
        finalTranscript = "";
        
        // Update UI states
        const micBtn = document.getElementById("record-btn");
        micBtn.classList.add("active");
        micBtn.querySelector("i").className = "fa-solid fa-microphone-slash";
        
        document.getElementById("rec-indicator").classList.remove("hidden");
        document.getElementById("transcript-placeholder").classList.add("hidden");
        document.getElementById("transcript-text").innerText = "";
        document.getElementById("audio-input-status-text").innerText = "Listening... Speak now.";
        document.getElementById("submit-answer-btn").disabled = true;
        
        resetSilenceTimer();
    };

    recognition.onresult = (event) => {
        let interimTranscript = "";
        
        for (let i = event.resultIndex; i < event.results.length; ++i) {
            if (event.results[i].isFinal) {
                finalTranscript += event.results[i][0].transcript;
            } else {
                interimTranscript += event.results[i][0].transcript;
            }
        }
        
        const renderedText = finalTranscript + interimTranscript;
        document.getElementById("transcript-text").innerText = renderedText;
        
        // Auto-enable submit button if there is readable input
        if (renderedText.trim().length > 0) {
            document.getElementById("submit-answer-btn").disabled = false;
        }
        
        // Reset silence timer on active speaking results
        resetSilenceTimer();
    };

    recognition.onerror = (event) => {
        console.error("Speech Recognition Error:", event.error);
        if (event.error !== "no-speech") {
            stopRecordingState();
        }
    };

    recognition.onend = () => {
        // If the recognition stopped but state is still recording, restart (Chrome socket timeout safety)
        if (isRecording) {
            try {
                recognition.start();
            } catch (e) {
                stopRecordingState();
            }
        }
    };
}

function resetSilenceTimer() {
    if (silenceTimer) clearTimeout(silenceTimer);
    
    // Auto-stop recording after 2.5 seconds of silence
    silenceTimer = setTimeout(() => {
        if (isRecording) {
            console.log("Auto-stopped recording due to 2.5s of silence.");
            stopRecordingAndSubmit();
        }
    }, 2500);
}

function stopRecordingState() {
    isRecording = false;
    if (recognition) {
        recognition.stop();
    }
    if (silenceTimer) clearTimeout(silenceTimer);
    
    const micBtn = document.getElementById("record-btn");
    micBtn.classList.remove("active");
    micBtn.querySelector("i").className = "fa-solid fa-microphone";
    document.getElementById("rec-indicator").classList.add("hidden");
    document.getElementById("audio-input-status-text").innerText = "Recording stopped. Click Mic to record again.";
}

function stopRecordingAndSubmit() {
    stopRecordingState();
    
    // Submit answer automatically if candidate spoke something
    const answerText = document.getElementById("transcript-text").innerText.trim();
    if (answerText.length > 0) {
        submitAnswer(answerText);
    } else {
        document.getElementById("transcript-placeholder").classList.remove("hidden");
        document.getElementById("audio-input-status-text").innerText = "No speech detected. Click mic to answer.";
    }
}

// ==========================================
// INTERVIEW LOGIC / API INTEGRATIONS
// ==========================================
function setupInterviewControls() {
    const startBtn = document.getElementById("start-btn");
    const micBtn = document.getElementById("record-btn");
    const submitBtn = document.getElementById("submit-answer-btn");
    const endEarlyBtn = document.getElementById("end-interview-early-btn");

    // Click "Start Interview"
    startBtn.addEventListener("click", () => {
        if (!resumeFile) return;
        runInterviewSetupPipeline();
    });

    // Mic click
    micBtn.addEventListener("click", () => {
        if (!recognition) {
            alert("Speech recognition is not supported in this browser. Please type or use Chrome.");
            return;
        }

        if (isRecording) {
            stopRecordingState();
            // Manual stop enables submit button to allow edit or immediate submit
            const text = document.getElementById("transcript-text").innerText.trim();
            if (text.length > 0) {
                submitBtn.disabled = false;
            }
        } else {
            // Cancel TTS voice if active
            window.speechSynthesis.cancel();
            recognition.start();
        }
    });

    // Submit Answer click
    submitBtn.addEventListener("click", () => {
        stopRecordingState();
        const text = document.getElementById("transcript-text").innerText.trim();
        if (text.length > 0) {
            submitAnswer(text);
        }
    });
    

    // End Interview Early
    endEarlyBtn.addEventListener("click", () => {
        if (confirm("Are you sure you want to end the interview now? You will receive evaluation on the questions answered so far.")) {
            stopRecordingState();
            window.speechSynthesis.cancel();
            endInterview();
        }
    });
}

// Chain setup pipeline call// Step 1: Upload Resume
async function step1UploadResume() {
    if (isProcessingSetup) return;
    isProcessingSetup = true;

    const overlay = document.getElementById("setup-loading-overlay");
    const loaderTitle = document.getElementById("loader-title");
    const loaderDesc = document.getElementById("loader-desc");
    const stepUpload = document.getElementById("step-upload");
    const stepParse = document.getElementById("step-parse");
    const stepBank = document.getElementById("step-bank");

    overlay.classList.remove("hidden");
    [stepUpload, stepParse, stepBank].forEach(el => el.className = "step-item");
    stepUpload.className = "step-item active";

    loaderTitle.innerText = "Uploading Resume...";
    loaderDesc.innerText = "Storing your PDF resume securely in Supabase Storage.";

    try {
        const uploadData = new FormData();
        uploadData.append("file", resumeFile);

        const uploadRes = await fetch("/api/upload-resume", {
            method: "POST",
            body: uploadData
        });

        await checkResponse(uploadRes, "Upload failed");

        const uploadResult = await uploadRes.json();
        resumeId = uploadResult.resume_id;

        stepUpload.className = "step-item complete";
        stepUpload.querySelector("i").className = "fa-solid fa-circle-check";

        isProcessingSetup = false;
        await step2ParseResume();
    } catch (e) {
        isProcessingSetup = false;
        overlay.classList.add("hidden");
        handleApiError(e, step1UploadResume);
    }
}

// Step 2: Parse Resume
async function step2ParseResume() {
    if (isProcessingSetup) return;
    isProcessingSetup = true;

    const overlay = document.getElementById("setup-loading-overlay");
    const loaderTitle = document.getElementById("loader-title");
    const loaderDesc = document.getElementById("loader-desc");
    const stepParse = document.getElementById("step-parse");

    overlay.classList.remove("hidden");
    stepParse.className = "step-item active";
    loaderTitle.innerText = "Analyzing Experience...";
    loaderDesc.innerText = "Gemini is extracting structures, projects, and skills from your resume.";

    try {
        const parseRes = await fetch("/api/parse-resume", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ resume_id: resumeId })
        });

        await checkResponse(parseRes, "Parsing failed");

        stepParse.className = "step-item complete";
        stepParse.querySelector("i").className = "fa-solid fa-circle-check";

        isProcessingSetup = false;
        await step3GenerateQuestionBank();
    } catch (e) {
        isProcessingSetup = false;
        overlay.classList.add("hidden");
        handleApiError(e, step2ParseResume);
    }
}

// Step 3: Question Bank Generation
async function step3GenerateQuestionBank() {
    if (isProcessingSetup) return;
    isProcessingSetup = true;

    const overlay = document.getElementById("setup-loading-overlay");
    const loaderTitle = document.getElementById("loader-title");
    const loaderDesc = document.getElementById("loader-desc");
    const stepBank = document.getElementById("step-bank");

    overlay.classList.remove("hidden");
    stepBank.className = "step-item active";
    loaderTitle.innerText = "Curating Interview Questions...";
    loaderDesc.innerText = "Designing customized technical and behavioral questions from your background.";

    try {
        const targetRole = document.getElementById("target-role").value.trim();
        const bankRes = await fetch("/api/generate-question-bank", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                resume_id: resumeId,
                target_role: targetRole || null
            })
        });

        await checkResponse(bankRes, "Question bank generation failed");

        const bankResult = await bankRes.json();
        sessionId = bankResult.session_id;

        stepBank.className = "step-item complete";
        stepBank.querySelector("i").className = "fa-solid fa-circle-check";

        isProcessingSetup = false;
        await step4StartInterview();
    } catch (e) {
        isProcessingSetup = false;
        overlay.classList.add("hidden");
        handleApiError(e, step3GenerateQuestionBank);
    }
}

// Step 4: Start Interview
async function step4StartInterview() {
    if (isProcessingSetup) return;
    isProcessingSetup = true;

    const overlay = document.getElementById("setup-loading-overlay");
    const loaderTitle = document.getElementById("loader-title");
    const loaderDesc = document.getElementById("loader-desc");

    overlay.classList.remove("hidden");
    loaderTitle.innerText = "Starting Interview...";
    loaderDesc.innerText = "Initializing connection with your interviewer voice.";

    try {
        const targetRole = document.getElementById("target-role").value.trim();
        const startRes = await fetch("/api/interview/start", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                resume_id: resumeId,
                session_id: sessionId,
                voice_preference: VOICE_PREFERENCE,
                target_role: targetRole || null
            })
        });

        await checkResponse(startRes, "Start failed");

        const startResult = await startRes.json();
        currentQuestionId = startResult.question_id;
        currentQuestionText = startResult.question_text;
        questionCount = 1;

        // Setup Interview UI details
        document.getElementById("question-text").innerText = currentQuestionText;
        document.getElementById("question-source-badge").innerText = "Topic 1 (Seed)";
        updateProgressBar(1);

        // Hide loader overlay and switch screens
        overlay.classList.add("hidden");
        showScreen("interview-screen");

        // Speak initial question, then auto-trigger mic capture on completion
        speakTTS(currentQuestionText, () => {
            if (recognition) {
                recognition.start();
            }
        });
        isProcessingSetup = false;
    } catch (e) {
        isProcessingSetup = false;
        overlay.classList.add("hidden");
        handleApiError(e, step4StartInterview);
    }
}

// Chain setup pipeline calls
async function runInterviewSetupPipeline() {
    await step1UploadResume();
}

function updateProgressBar(count) {
    // Fill status progress bar. Standard target length is 8-12 turns. Let's display percentage based on 10 turns.
    const pct = Math.min((count / targetQuestionLimit) * 100, 100);
    document.getElementById("interview-progress-bar").style.width = `${pct}%`;
    document.getElementById("progress-fraction-text").innerText = `Exchange ${count} of ~${targetQuestionLimit}`;
}

async function submitAnswer(answerText) {
    if (isProcessingAnswer) return;
    isProcessingAnswer = true;

    const thinkingOverlay = document.getElementById("thinking-overlay");
    thinkingOverlay.classList.remove("hidden");
    
    // Disable submit button and set spinner text
    const submitBtn = document.getElementById("submit-answer-btn");
    const originalHTML = submitBtn.innerHTML;
    submitBtn.disabled = true;
    submitBtn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Submitting...`;
    
    try {
        const res = await fetch("/api/interview/answer", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                session_id: sessionId,
                question_bank_id: currentQuestionId,
                answer_text: answerText
            })
        });
        
        await checkResponse(res, "Submit failed");
        
        const result = await res.json();
        thinkingOverlay.classList.add("hidden");
        
        // Clear old transcript text area
        document.getElementById("transcript-text").innerText = "";
        document.getElementById("transcript-placeholder").classList.remove("hidden");
        submitBtn.disabled = true;
        
        if (result.session_complete) {
            isProcessingAnswer = false;
            submitBtn.innerHTML = originalHTML;
            endInterview();
            return;
        }
        
        // Load next question
        currentQuestionId = result.question_id;
        currentQuestionText = result.question_text;
        questionCount++;
        
        document.getElementById("question-text").innerText = currentQuestionText;
        document.getElementById("question-source-badge").innerText = result.is_followup ? "Follow-Up (Cross Question)" : `Topic ${questionCount} (Seed)`;
        updateProgressBar(questionCount);
        
        // Speak question and auto start recording after interviewer is done
        speakTTS(currentQuestionText, () => {
            if (recognition) {
                recognition.start();
            }
        });
        
        isProcessingAnswer = false;
        submitBtn.innerHTML = originalHTML;
        
    } catch (e) {
        thinkingOverlay.classList.add("hidden");
        submitBtn.disabled = false;
        submitBtn.innerHTML = originalHTML;
        isProcessingAnswer = false;
        handleApiError(e, () => submitAnswer(answerText));
    }
}

async function endInterview() {
    if (isProcessingEnd) return;
    isProcessingEnd = true;

    const thinkingOverlay = document.getElementById("thinking-overlay");
    thinkingOverlay.querySelector("h3").innerText = "Compiling Evaluation Report...";
    thinkingOverlay.querySelector("p").innerText = "Gemini is grading transcript exchanges, extracting quotes, and composing feedback.";
    thinkingOverlay.classList.remove("hidden");
    
    try {
        const res = await fetch("/api/interview/end", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ session_id: sessionId })
        });
        
        await checkResponse(res, "Failed to generate report");
        
        const report = await res.json();
        renderFeedbackReport(report);
        
        thinkingOverlay.classList.add("hidden");
        showScreen("report-screen");
        isProcessingEnd = false;
        
    } catch (e) {
        thinkingOverlay.classList.add("hidden");
        isProcessingEnd = false;
        handleApiError(e, endInterview);
    }
}

// ==========================================
// RENDER REPORT FEEDBACK
// ==========================================
function renderFeedbackReport(report) {
    const overallScore = parseFloat(report.overall_score || 0).toFixed(1);
    document.getElementById("report-score-value").innerText = overallScore;
    
    // Set SVG radial progress fill offset
    // Circumference = 251.2
    // offset = 251.2 - (percentage * 251.2)
    const pct = overallScore / 10;
    const offset = 251.2 - (pct * 251.2);
    document.getElementById("report-radial-fill").style.strokeDashoffset = offset;
    
    document.getElementById("report-summary-text").innerText = report.summary_text || "No summary provided.";
    
    // Render dynamic topics list
    const topicsContainer = document.getElementById("report-topics-container");
    topicsContainer.innerHTML = "";
    
    const topicScores = report.topic_scores || [];
    topicScores.forEach(item => {
        const topicCard = document.createElement("div");
        topicCard.className = "topic-item";
        
        const scorePct = (item.score / 10) * 100;
        
        topicCard.innerHTML = `
            <div class="topic-header">
                <span class="topic-title">${item.topic}</span>
                <span class="topic-score-badge">${item.score}/10</span>
            </div>
            <div class="topic-progress-bar">
                <div class="topic-progress-fill" style="width: ${scorePct}%"></div>
            </div>
            <p class="topic-justification">${item.justification}</p>
            ${item.evidence_excerpt ? `
                <div class="topic-evidence">
                    <strong>Evidence Excerpt</strong>
                    "${item.evidence_excerpt}"
                </div>
            ` : ""}
        `;
        
        topicsContainer.appendChild(topicCard);
    });
}
