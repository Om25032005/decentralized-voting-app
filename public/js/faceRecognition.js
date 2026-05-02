// ===== Face Recognition Module with Liveness Detection =====
// Uses face-api.js for face detection + anti-spoofing challenges

const FaceModule = (() => {
    let modelsLoaded = false;
    let videoStream = null;
    let currentMode = null; // 'register' or 'verify'
    let onCaptureCallback = null;
    let livenessState = { step: 0, passed: false, challenges: [] };
    let blinkTracker = { lastEAR: null, blinkDetected: false, frameCount: 0 };

    const MODEL_URL = 'https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.12/model/';

    // Liveness challenge types
    const CHALLENGES = [
        { type: 'blink', instruction: 'Blink your eyes twice', icon: 'fa-eye' },
        { type: 'nod', instruction: 'Slowly nod your head up and down', icon: 'fa-arrows-alt-v' },
        { type: 'turn', instruction: 'Slowly turn your head left then right', icon: 'fa-arrows-alt-h' },
        { type: 'smile', instruction: 'Give a natural smile', icon: 'fa-smile' }
    ];

    // Load face-api.js models
    async function loadModels() {
        if (modelsLoaded) return true;
        try {
            console.log('🧠 Loading face recognition models...');
            await Promise.all([
                faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
                faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
                faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL),
                faceapi.nets.faceExpressionNet.loadFromUri(MODEL_URL)
            ]);
            modelsLoaded = true;
            console.log('✅ Face models loaded (including expressions for liveness)');
            return true;
        } catch (err) {
            console.error('Failed to load face models:', err);
            return false;
        }
    }

    // Start webcam
    async function startCamera() {
        try {
            const video = document.getElementById('videoFeed');
            const status = document.getElementById('cameraStatus');
            const captureBtn = document.getElementById('captureBtn');

            status.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Starting camera...';

            videoStream = await navigator.mediaDevices.getUserMedia({
                video: { width: 640, height: 480, facingMode: 'user' }
            });

            video.srcObject = videoStream;
            await video.play();

            const loaded = await loadModels();
            if (!loaded) {
                status.innerHTML = '<i class="fas fa-exclamation-triangle"></i> Model loading failed';
                return false;
            }

            // Show liveness UI for registration mode
            if (currentMode === 'register') {
                initLivenessChallenge();
            } else {
                status.innerHTML = '<i class="fas fa-check-circle" style="color: var(--success)"></i> Camera ready';
                captureBtn.disabled = false;
            }
            return true;
        } catch (err) {
            console.error('Camera error:', err);
            const status = document.getElementById('cameraStatus');
            status.innerHTML = '<i class="fas fa-exclamation-triangle"></i> Camera access denied';
            return false;
        }
    }

    // Stop webcam
    function stopCamera() {
        if (videoStream) {
            videoStream.getTracks().forEach(track => track.stop());
            videoStream = null;
        }
        const video = document.getElementById('videoFeed');
        if (video) video.srcObject = null;
        livenessState = { step: 0, passed: false, challenges: [] };
        blinkTracker = { lastEAR: null, blinkDetected: false, frameCount: 0 };
    }

    // ===== Liveness Detection =====

    function initLivenessChallenge() {
        // Pick 2 random challenges for liveness check
        const shuffled = [...CHALLENGES].sort(() => Math.random() - 0.5);
        livenessState = {
            step: 0,
            passed: false,
            challenges: shuffled.slice(0, 2)
        };
        showLivenessStep();
        startLivenessMonitor();
    }

    function showLivenessStep() {
        const status = document.getElementById('cameraStatus');
        const hint = document.getElementById('faceHint');
        const captureBtn = document.getElementById('captureBtn');

        if (livenessState.step >= livenessState.challenges.length) {
            // All challenges passed!
            livenessState.passed = true;
            status.innerHTML = '<i class="fas fa-shield-alt" style="color: var(--success)"></i> Liveness verified!';
            hint.textContent = 'Click capture to proceed';
            captureBtn.disabled = false;
            captureBtn.innerHTML = '<i class="fas fa-camera"></i> Capture Face';
            return;
        }

        const challenge = livenessState.challenges[livenessState.step];
        status.innerHTML = `<i class="fas ${challenge.icon}" style="color: var(--accent-primary)"></i> Liveness Check (${livenessState.step + 1}/${livenessState.challenges.length})`;
        hint.textContent = challenge.instruction;
        captureBtn.disabled = true;
        captureBtn.innerHTML = '<i class="fas fa-lock"></i> Complete Liveness Check';
    }

    let livenessMonitorInterval = null;
    let headPositions = [];

    function startLivenessMonitor() {
        if (livenessMonitorInterval) clearInterval(livenessMonitorInterval);
        headPositions = [];

        livenessMonitorInterval = setInterval(async () => {
            if (livenessState.passed || livenessState.step >= livenessState.challenges.length) {
                clearInterval(livenessMonitorInterval);
                return;
            }

            const video = document.getElementById('videoFeed');
            if (!video || !video.srcObject) return;

            try {
                const detection = await faceapi
                    .detectSingleFace(video, new faceapi.TinyFaceDetectorOptions())
                    .withFaceLandmarks()
                    .withFaceExpressions();

                if (!detection) return;

                const challenge = livenessState.challenges[livenessState.step];
                let challengePassed = false;

                switch (challenge.type) {
                    case 'blink':
                        challengePassed = detectBlink(detection.landmarks);
                        break;
                    case 'nod':
                        challengePassed = detectNod(detection.landmarks);
                        break;
                    case 'turn':
                        challengePassed = detectTurn(detection.landmarks);
                        break;
                    case 'smile':
                        challengePassed = detection.expressions.happy > 0.7;
                        break;
                }

                if (challengePassed) {
                    const hint = document.getElementById('faceHint');
                    hint.textContent = '✅ Challenge passed!';
                    livenessState.step++;

                    // Brief pause before next challenge
                    await new Promise(r => setTimeout(r, 800));
                    showLivenessStep();
                    headPositions = [];
                    blinkTracker = { lastEAR: null, blinkDetected: false, frameCount: 0 };
                }
            } catch (err) {
                // Silently ignore detection errors during monitoring
            }
        }, 200);
    }

    // Eye Aspect Ratio for blink detection
    function calculateEAR(landmarks) {
        const leftEye = landmarks.getLeftEye();
        const rightEye = landmarks.getRightEye();

        function earForEye(eye) {
            const height1 = Math.sqrt(Math.pow(eye[1].x - eye[5].x, 2) + Math.pow(eye[1].y - eye[5].y, 2));
            const height2 = Math.sqrt(Math.pow(eye[2].x - eye[4].x, 2) + Math.pow(eye[2].y - eye[4].y, 2));
            const width = Math.sqrt(Math.pow(eye[0].x - eye[3].x, 2) + Math.pow(eye[0].y - eye[3].y, 2));
            return (height1 + height2) / (2.0 * width);
        }

        return (earForEye(leftEye) + earForEye(rightEye)) / 2.0;
    }

    function detectBlink(landmarks) {
        const ear = calculateEAR(landmarks);
        const BLINK_THRESHOLD = 0.21;

        if (blinkTracker.lastEAR !== null) {
            if (blinkTracker.lastEAR > BLINK_THRESHOLD && ear < BLINK_THRESHOLD) {
                blinkTracker.frameCount++;
            }
        }
        blinkTracker.lastEAR = ear;

        // Need 2 blinks
        return blinkTracker.frameCount >= 2;
    }

    function detectNod(landmarks) {
        const nose = landmarks.getNose();
        const noseY = nose[3].y; // nose tip
        headPositions.push({ y: noseY, time: Date.now() });

        // Keep last 30 positions
        if (headPositions.length > 30) headPositions.shift();
        if (headPositions.length < 10) return false;

        // Look for up-down movement
        const ys = headPositions.map(p => p.y);
        const minY = Math.min(...ys);
        const maxY = Math.max(...ys);
        const range = maxY - minY;

        return range > 25; // Sufficient vertical movement
    }

    function detectTurn(landmarks) {
        const nose = landmarks.getNose();
        const noseX = nose[3].x;
        headPositions.push({ x: noseX, time: Date.now() });

        if (headPositions.length > 30) headPositions.shift();
        if (headPositions.length < 10) return false;

        const xs = headPositions.map(p => p.x);
        const minX = Math.min(...xs);
        const maxX = Math.max(...xs);
        const range = maxX - minX;

        return range > 40; // Sufficient horizontal movement
    }

    // ===== Face Capture =====

    async function detectFace() {
        const video = document.getElementById('videoFeed');
        if (!video || !video.srcObject) return null;

        const detection = await faceapi
            .detectSingleFace(video, new faceapi.TinyFaceDetectorOptions())
            .withFaceLandmarks()
            .withFaceDescriptor();

        return detection;
    }

    async function captureFaceDescriptor() {
        const status = document.getElementById('cameraStatus');
        const hint = document.getElementById('faceHint');

        // Check liveness passed (for registration mode)
        if (currentMode === 'register' && !livenessState.passed) {
            hint.textContent = 'Complete the liveness check first';
            return null;
        }

        status.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Capturing face...';
        hint.textContent = 'Hold still...';

        const descriptors = [];
        const SAMPLES = 3;

        for (let i = 0; i < SAMPLES; i++) {
            const detection = await detectFace();
            if (detection) {
                descriptors.push(Array.from(detection.descriptor));
                status.innerHTML = `<i class="fas fa-check-circle" style="color: var(--success)"></i> Sample ${i + 1}/${SAMPLES}`;
            } else {
                status.innerHTML = '<i class="fas fa-exclamation-triangle"></i> No face detected. Try again.';
                hint.textContent = 'Make sure your face is clearly visible';
                return null;
            }
            if (i < SAMPLES - 1) {
                await new Promise(r => setTimeout(r, 500));
            }
        }

        // Average the descriptors
        const avgDescriptor = new Array(128).fill(0);
        for (const desc of descriptors) {
            for (let i = 0; i < 128; i++) {
                avgDescriptor[i] += desc[i] / SAMPLES;
            }
        }

        const livenessLabel = currentMode === 'register' ? ' (liveness verified ✅)' : '';
        status.innerHTML = `<i class="fas fa-check-circle" style="color: var(--success)"></i> Face captured!${livenessLabel}`;
        hint.textContent = 'Face captured successfully';

        return avgDescriptor;
    }

    function compareDescriptors(desc1, desc2) {
        if (!desc1 || !desc2 || desc1.length !== desc2.length) return Infinity;
        let sum = 0;
        for (let i = 0; i < desc1.length; i++) {
            sum += Math.pow(desc1[i] - desc2[i], 2);
        }
        return Math.sqrt(sum);
    }

    function openModal(mode, callback) {
        currentMode = mode;
        onCaptureCallback = callback;

        const modal = document.getElementById('faceModal');
        const title = document.getElementById('faceModalTitle');
        const captureBtn = document.getElementById('captureBtn');

        if (mode === 'register') {
            title.textContent = 'Face Registration + Liveness Check';
            captureBtn.innerHTML = '<i class="fas fa-lock"></i> Complete Liveness Check';
        } else {
            title.textContent = 'Face Verification';
            captureBtn.innerHTML = '<i class="fas fa-search"></i> Verify Face';
        }
        captureBtn.disabled = true;

        modal.style.display = 'flex';
        startCamera();
    }

    function closeModal() {
        const modal = document.getElementById('faceModal');
        modal.style.display = 'none';
        stopCamera();
        currentMode = null;
        onCaptureCallback = null;
        if (livenessMonitorInterval) clearInterval(livenessMonitorInterval);
    }

    async function handleCapture() {
        const captureBtn = document.getElementById('captureBtn');
        captureBtn.disabled = true;
        captureBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Processing...';

        const descriptor = await captureFaceDescriptor();

        if (descriptor && onCaptureCallback) {
            onCaptureCallback(descriptor);
        } else if (!descriptor) {
            captureBtn.disabled = false;
            captureBtn.innerHTML = currentMode === 'register'
                ? '<i class="fas fa-camera"></i> Try Again'
                : '<i class="fas fa-search"></i> Try Again';
        }
    }

    return {
        loadModels, startCamera, stopCamera,
        detectFace, captureFaceDescriptor, compareDescriptors,
        openModal, closeModal, handleCapture,
        get modelsLoaded() { return modelsLoaded; },
        get livenessVerified() { return livenessState.passed; }
    };
})();

// Global functions for HTML onclick handlers
function closeFaceModal() {
    FaceModule.closeModal();
}

function captureFace() {
    FaceModule.handleCapture();
}
