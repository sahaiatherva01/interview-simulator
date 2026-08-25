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

document.addEventListener("DOMContentLoaded", () => {
    initApp();
});

function initApp() {
    setupScreenTransitions();
    setupFileUpload();
    setupVoiceConfiguration();
    setupSpeechRecognition();
    setupInterviewControls();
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

// Chain setup pipeline calls
async function runInterviewSetupPipeline() {
    const overlay = document.getElementById("setup-loading-overlay");
    const loaderTitle = document.getElementById("loader-title");
    const loaderDesc = document.getElementById("loader-desc");
    
    const stepUpload = document.getElementById("step-upload");
    const stepParse = document.getElementById("step-parse");
    const stepBank = document.getElementById("step-bank");
    
    // Reset steps UI
    overlay.classList.remove("hidden");
    [stepUpload, stepParse, stepBank].forEach(el => el.className = "step-item");
    
    try {
        // Step 1: Upload
        stepUpload.classList.add("active");
        loaderTitle.innerText = "Uploading Resume...";
        loaderDesc.innerText = "Storing your PDF resume securely in Supabase Storage.";
        
        const uploadData = new FormData();
        uploadData.append("file", resumeFile);
        
        const uploadRes = await fetch("/api/upload-resume", {
            method: "POST",
            body: uploadData
        });
        
        if (!uploadRes.ok) {
            const err = await uploadRes.json();
            throw new Error(err.error || "Upload failed");
        }
        
        const uploadResult = await uploadRes.json();
        resumeId = uploadResult.resume_id;
        const localSessionId = uploadResult.session_id; // Browser UUID if database requires it
        
        stepUpload.className = "step-item complete";
        stepUpload.querySelector("i").className = "fa-solid fa-circle-check";
        
        // Step 2: Parse
        stepParse.classList.add("active");
        loaderTitle.innerText = "Analyzing Experience...";
        loaderDesc.innerText = "Gemini is extracting structures, projects, and skills from your resume.";
        
        const parseRes = await fetch("/api/parse-resume", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ resume_id: resumeId })
        });
        
        if (!parseRes.ok) {
            const err = await parseRes.json();
            throw new Error(err.error || "Parsing failed");
        }
        
        stepParse.className = "step-item complete";
        stepParse.querySelector("i").className = "fa-solid fa-circle-check";
        
        // Step 3: Question Bank Generation
        stepBank.classList.add("active");
        loaderTitle.innerText = "Curating Interview Questions...";
        loaderDesc.innerText = "Designing customized technical and behavioral questions from your background.";
        
        const targetRole = document.getElementById("target-role").value.trim();
        const bankRes = await fetch("/api/generate-question-bank", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                resume_id: resumeId,
                target_role: targetRole || null
            })
        });
        
        if (!bankRes.ok) {
            const err = await bankRes.json();
            throw new Error(err.error || "Question bank generation failed");
        }
        
        const bankResult = await bankRes.json();
        sessionId = bankResult.session_id;
        
        stepBank.className = "step-item complete";
        stepBank.querySelector("i").className = "fa-solid fa-circle-check";
        
        // Step 4: Start Interview
        loaderTitle.innerText = "Starting Interview...";
        loaderDesc.innerText = "Initializing connection with your interviewer voice.";
        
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
        
        if (!startRes.ok) {
            const err = await startRes.json();
            throw new Error(err.error || "Start failed");
        }
        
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
        
    } catch (e) {
        overlay.classList.add("hidden");
        alert("Setup failed: " + e.message);
    }
}

function updateProgressBar(count) {
    // Fill status progress bar. Standard target length is 8-12 turns. Let's display percentage based on 10 turns.
    const pct = Math.min((count / targetQuestionLimit) * 100, 100);
    document.getElementById("interview-progress-bar").style.width = `${pct}%`;
    document.getElementById("progress-fraction-text").innerText = `Exchange ${count} of ~${targetQuestionLimit}`;
}

async function submitAnswer(answerText) {
    const thinkingOverlay = document.getElementById("thinking-overlay");
    thinkingOverlay.classList.remove("hidden");
    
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
        
        if (!res.ok) {
            const err = await res.json();
            throw new Error(err.error || "Submit failed");
        }
        
        const result = await res.json();
        thinkingOverlay.classList.add("hidden");
        
        // Clear old transcript text area
        document.getElementById("transcript-text").innerText = "";
        document.getElementById("transcript-placeholder").classList.remove("hidden");
        document.getElementById("submit-answer-btn").disabled = true;
        
        if (result.session_complete) {
            // End of interview bank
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
        
    } catch (e) {
        thinkingOverlay.classList.add("hidden");
        alert("Answer submission failed: " + e.message);
    }
}

async function endInterview() {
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
        
        if (!res.ok) {
            const err = await res.json();
            throw new Error(err.error || "Failed to generate report");
        }
        
        const report = await res.json();
        renderFeedbackReport(report);
        
        thinkingOverlay.classList.add("hidden");
        showScreen("report-screen");
        
    } catch (e) {
        thinkingOverlay.classList.add("hidden");
        alert("Ending interview failed: " + e.message);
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
