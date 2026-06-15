const circleTop = document.querySelector(".circlet-top")
const circleLeft = document.querySelector(".circle-left")
const circleRight = document.querySelector(".circle-right")
const circleBottom = document.querySelector(".circle-bottom")

setupAnimationEndListener(circleTop, "animateInflate")
setupAnimationEndListener(circleBottom, "animateDeflate")
setupAnimationEndListener(circleRight, "animateRollToRight")
setupAnimationEndListener(circleLeft, "animateRollToLeft")

let scoreCount = 0
let scoreDisplay = document.querySelector(".score-digit")
let instructionDisplay = document.querySelector(".action")
let feedbackDisplay = document.querySelector(".feedback")
let timerBar = document.getElementById("timer-bar")

// --- Configuración del juego ---
const DIRECTIONS = ["top", "bottom", "left", "right"]
const DIRECTION_LABELS = {
    top:    "↑ ARRIBA",
    bottom: "↓ ABAJO",
    left:   "← IZQUIERDA",
    right:  "→ DERECHA"
}
const MIN_DURATION         = 1000   // ms mínimo (a partir de 500 puntos)
const MAX_DURATION         = 5000   // ms máximo (con 0 puntos)
const MAX_SCORE_FOR_SPEED  = 200    // puntos a los que se alcanza el mínimo
const DETECTION_THRESHOLD  = 0.75   // confianza mínima para registrar una pose

function getChallengeDuration() {
    const fraction = Math.min(scoreCount, MAX_SCORE_FOR_SPEED) / MAX_SCORE_FOR_SPEED
    return Math.round(MAX_DURATION - fraction * (MAX_DURATION - MIN_DURATION))
}

let currentChallenge = null
let challengeScored = false    // true cuando ya se ha sumado el punto en este reto
let challengeTimer = null
let feedbackClearTimer = null
let gameStarted = false
let actionType = ""

const URL = "https://teachablemachine.withgoogle.com/models/fJkvljaju/"
let model, webcam, ctx, maxPredictions
let timerCountdown = document.getElementById("timer-countdown")
let btnStart, btnStop
let gameOver = document.getElementById("game-over")
let gameOverMessage = document.getElementById("game-over-message")
let timerRAF = null
let globalTimerInterval = null
let globalTimeLeft = 60
let globalTimerEl = document.getElementById("global-timer")

async function init() {
    const modelURL = URL + "model.json"
    const metadataURL = URL + "metadata.json"

    model = await tmPose.load(modelURL, metadataURL)
    maxPredictions = model.getTotalClasses()

    const size = 400
    const flip = true
    webcam = new tmPose.Webcam(size, size, flip)
    await webcam.setup()
    await webcam.play()
    window.requestAnimationFrame(loop)

    const canvas = document.getElementById("canvas")
    canvas.width = size
    canvas.height = size
    ctx = canvas.getContext("2d")
    btnStart = document.getElementById("btn-start")
    btnStop = document.getElementById("btn-stop")
    btnStart.style.display = "block"
    btnStart.addEventListener("click", () => {
        btnStart.style.display = "none"
        btnStop.style.display = "block"
        gameStarted = true
        startGlobalTimer()
        startNewChallenge()
    })
    btnStop.addEventListener("click", stopGame)
    document.getElementById("btn-restart").addEventListener("click", restartGame)
}

function startNewChallenge() {
    if (!gameStarted) return
    currentChallenge = DIRECTIONS[Math.floor(Math.random() * DIRECTIONS.length)]
    challengeScored = false

    instructionDisplay.textContent = DIRECTION_LABELS[currentChallenge]
    feedbackDisplay.textContent = ""
    feedbackDisplay.className = "feedback game-font"

    startTimerDisplay(getChallengeDuration())

    if (challengeTimer) clearTimeout(challengeTimer)
    challengeTimer = setTimeout(handleTimeout, getChallengeDuration())
}

function handleTimeout() {
    stopTimerDisplay()
    if (feedbackClearTimer) clearTimeout(feedbackClearTimer)
    feedbackDisplay.textContent = ""
    feedbackDisplay.className = "feedback game-font"
    startNewChallenge()
}

function showFeedback(text, cssClass) {
    feedbackDisplay.textContent = text
    feedbackDisplay.className = "feedback game-font " + cssClass
}

async function loop(timestamp) {
    webcam.update()
    await predict()
    window.requestAnimationFrame(loop)
}

async function predict() {
    const { pose, posenetOutput } = await model.estimatePose(webcam.canvas)
    const prediction = await model.predict(posenetOutput)

    // Buscar la pose con mayor confianza
    let bestClass = "neutral"
    let bestProb = 0
    for (let i = 0; i < maxPredictions; i++) {
        if (prediction[i].probability > bestProb) {
            bestProb = prediction[i].probability
            bestClass = prediction[i].className
        }
    }
    actionType = (bestProb >= DETECTION_THRESHOLD && bestClass !== "neutral") ? bestClass : ""

    // Lógica del reto: el timer siempre llega a 0; solo se puntúa una vez por reto
    if (gameStarted && currentChallenge && actionType) {
        if (actionType === currentChallenge && !challengeScored) {
            challengeScored = true
            triggerAnimation(getCircleForDirection(currentChallenge), getAnimationForDirection(currentChallenge))
            updateScore(10)
            showFeedback("¡Correcto! +10", "feedback-correct")
            scheduleFeedbackClear(1500)
            if (scoreCount >= MAX_SCORE_FOR_SPEED) setTimeout(winGame, 800)
        } else if (actionType !== currentChallenge && !challengeScored) {
            showFeedback("✗", "feedback-wrong")
            scheduleFeedbackClear(700)
        }
    }

    drawPose(pose)
}

function getCircleForDirection(dir) {
    switch (dir) {
        case "top":    return circleTop
        case "bottom": return circleBottom
        case "left":   return circleLeft
        case "right":  return circleRight
    }
}

function getAnimationForDirection(dir) {
    switch (dir) {
        case "top":    return "animateInflate"
        case "bottom": return "animateDeflate"
        case "left":   return "animateRollToLeft"
        case "right":  return "animateRollToRight"
    }
}

function drawPose(pose) {
    if (webcam.canvas) {
        ctx.drawImage(webcam.canvas, 0, 0)
        if (pose) {
            const minPartConfidence = 0.5
            tmPose.drawKeypoints(pose.keypoints, minPartConfidence, ctx)
            tmPose.drawSkeleton(pose.keypoints, minPartConfidence, ctx)
        }
    }
}

function reapplyAnimationClass(element, animationClass) {
    element.classList.remove(animationClass)
    void element.offsetWidth
    element.classList.add(animationClass)
}

function setupAnimationEndListener(element, animationClass) {
    element.addEventListener("animationend", function () {
        element.classList.remove(animationClass)
    })
}

function triggerAnimation(element, animationClass) {
    if (!element.classList.contains(animationClass)) {
        element.classList.add(animationClass)
    }
}

function startTimerDisplay(duration) {
    if (timerRAF) cancelAnimationFrame(timerRAF)
    const startTime = Date.now()
    const total = duration
    timerBar.style.transform = "scaleX(1)"
    timerBar.style.background = "hsl(120, 100%, 45%)"
    timerCountdown.textContent = Math.ceil(total / 1000)
    function frame() {
        const elapsed = Date.now() - startTime
        const remaining = Math.max(0, total - elapsed)
        const fraction = remaining / total
        timerBar.style.transform = `scaleX(${fraction})`
        const hue = Math.round(fraction * 120)
        timerBar.style.background = `hsl(${hue}, 100%, 45%)`
        timerCountdown.textContent = remaining > 0 ? Math.ceil(remaining / 1000) : ""
        if (remaining > 0) {
            timerRAF = requestAnimationFrame(frame)
        }
    }
    timerRAF = requestAnimationFrame(frame)
}

function stopTimerDisplay() {
    if (timerRAF) {
        cancelAnimationFrame(timerRAF)
        timerRAF = null
    }
    timerBar.style.transform = "scaleX(0)"
    timerCountdown.textContent = ""
}

function scheduleFeedbackClear(delay) {
    if (feedbackClearTimer) clearTimeout(feedbackClearTimer)
    feedbackClearTimer = setTimeout(() => {
        feedbackDisplay.textContent = ""
        feedbackDisplay.className = "feedback game-font"
        feedbackClearTimer = null
    }, delay)
}

function stopGame() {
    gameStarted = false
    challengeScored = true
    if (challengeTimer) clearTimeout(challengeTimer)
    if (feedbackClearTimer) clearTimeout(feedbackClearTimer)
    stopTimerDisplay()
    instructionDisplay.textContent = ""
    feedbackDisplay.textContent = ""
    feedbackDisplay.className = "feedback game-font"
    currentChallenge = null
    btnStop.style.display = "none"
    stopGlobalTimer()
    globalTimerEl.textContent = ""
    gameOverMessage.innerHTML = `Has terminado con <strong>${scoreCount}</strong> puntos.<br>¡Sigue practicando!`
    gameOverMessage.style.color = ""
    gameOver.classList.add("visible")
}

function timeUpGame() {
    gameStarted = false
    challengeScored = true
    if (challengeTimer) clearTimeout(challengeTimer)
    if (feedbackClearTimer) clearTimeout(feedbackClearTimer)
    stopTimerDisplay()
    instructionDisplay.textContent = ""
    feedbackDisplay.textContent = ""
    feedbackDisplay.className = "feedback game-font"
    currentChallenge = null
    btnStop.style.display = "none"
    globalTimerEl.textContent = ""
    const pct = Math.round((scoreCount / MAX_SCORE_FOR_SPEED) * 100)
    gameOverMessage.innerHTML = `¡Tiempo agotado!<br>Has conseguido <strong>${scoreCount} / ${MAX_SCORE_FOR_SPEED}</strong> puntos (${pct}%)`
    gameOverMessage.style.color = ""
    gameOver.classList.add("visible")
}

function winGame() {
    gameStarted = false
    challengeScored = true
    if (challengeTimer) clearTimeout(challengeTimer)
    if (feedbackClearTimer) clearTimeout(feedbackClearTimer)
    stopTimerDisplay()
    instructionDisplay.textContent = ""
    feedbackDisplay.textContent = ""
    feedbackDisplay.className = "feedback game-font"
    currentChallenge = null
    btnStop.style.display = "none"
    stopGlobalTimer()
    globalTimerEl.textContent = ""
    gameOverMessage.innerHTML = "¡¡Enhorabuena!!<br>¡Has llegado a los 200 puntos!"
    gameOverMessage.style.color = "var(--color-yellow-alt)"
    gameOver.classList.add("visible")
}

function restartGame() {
    scoreCount = 0
    scoreDisplay.innerText = 0
    globalTimerEl.textContent = ""
    gameOverMessage.style.color = ""
    gameOver.classList.remove("visible")
    btnStart.style.display = "block"
}

function startGlobalTimer() {
    stopGlobalTimer()
    globalTimeLeft = 60
    updateGlobalTimerDisplay()
    globalTimerInterval = setInterval(() => {
        globalTimeLeft--
        updateGlobalTimerDisplay()
        if (globalTimeLeft <= 0) {
            clearInterval(globalTimerInterval)
            globalTimerInterval = null
            timeUpGame()
        }
    }, 1000)
}

function stopGlobalTimer() {
    if (globalTimerInterval) {
        clearInterval(globalTimerInterval)
        globalTimerInterval = null
    }
}

function updateGlobalTimerDisplay() {
    const mins = Math.floor(globalTimeLeft / 60)
    const secs = globalTimeLeft % 60
    globalTimerEl.textContent = `${mins}:${secs.toString().padStart(2, "0")}`
    globalTimerEl.style.color = globalTimeLeft <= 10 ? "var(--color-red)" : ""
}

function updateScore(points) {
    scoreCount = Math.max(0, scoreCount + points)
    scoreDisplay.innerText = scoreCount
}
