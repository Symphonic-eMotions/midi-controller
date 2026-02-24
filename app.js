// Web MIDI API setup
let midiAccess = null;
let currentOutput = null;

const midiOutputSelect = document.getElementById('midi-output');
const midiChannelInput = document.getElementById('midi-channel');
const ccNumberInput = document.getElementById('cc-number');
const btnAddKnob = document.getElementById('btn-add-knob');
const knobsGrid = document.getElementById('knobs-grid');
const btnDemoSynth = document.getElementById('btn-demo-synth');

const pcNumberInput = document.getElementById('pc-number');
const btnAddPc = document.getElementById('btn-add-pc');
const pcGrid = document.getElementById('pc-grid');

// Optional Web Audio Synth context for local testing
let audioCtx = null;
let osc = null;
let gainNode = null;
let filterNode = null;
let synthEnabled = false;

function initSynth() {
    if (!audioCtx) {
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        osc = audioCtx.createOscillator();
        osc.type = 'sawtooth';

        filterNode = audioCtx.createBiquadFilter();
        filterNode.type = 'lowpass';
        filterNode.frequency.value = 1000;

        gainNode = audioCtx.createGain();
        gainNode.gain.value = 0; // muted by default

        osc.connect(filterNode);
        filterNode.connect(gainNode);
        gainNode.connect(audioCtx.destination);
        osc.start();
    }
}

btnDemoSynth.addEventListener('click', () => {
    initSynth();
    synthEnabled = !synthEnabled;
    if (audioCtx.state === 'suspended') {
        audioCtx.resume();
    }
    gainNode.gain.value = synthEnabled ? 0.3 : 0;
    btnDemoSynth.textContent = synthEnabled ? "Test Synth: ON" : "Toggle Test Synth";
    btnDemoSynth.style.borderColor = synthEnabled ? "var(--accent-color)" : "";
    btnDemoSynth.style.color = synthEnabled ? "var(--accent-color)" : "";
});

// Initialize MIDI
async function initMIDI() {
    try {
        midiAccess = await navigator.requestMIDIAccess({ sysex: false });
        populateOutputs();

        midiAccess.onstatechange = (e) => {
            if (e.port.type === 'output') {
                populateOutputs();
            }
        };
    } catch (err) {
        console.error('Could not access MIDI devices:', err);
        const opt = document.createElement('option');
        opt.text = "MIDI Not Supported/Allowed";
        midiOutputSelect.add(opt);
        midiOutputSelect.disabled = true;
    }
}

function populateOutputs() {
    if (!midiAccess) return;

    // Remember current selection
    const currentId = midiOutputSelect.value;

    // Clear existing
    midiOutputSelect.innerHTML = '<option value="">Select MIDI Output...</option>';

    const outputs = Array.from(midiAccess.outputs.values());
    outputs.forEach(output => {
        const option = document.createElement('option');
        option.value = output.id;
        option.text = output.name;
        midiOutputSelect.add(option);
    });

    // Restore or auto-select first available output
    if (currentId && midiAccess.outputs.get(currentId)) {
        midiOutputSelect.value = currentId;
        currentOutput = midiAccess.outputs.get(currentId);
    } else if (outputs.length > 0) {
        midiOutputSelect.value = outputs[0].id;
        currentOutput = outputs[0];
    }
}

midiOutputSelect.addEventListener('change', (e) => {
    if (e.target.value) {
        currentOutput = midiAccess.outputs.get(e.target.value);
    } else {
        currentOutput = null;
    }
});

// Send MIDI Message
function sendCCNumber(cc, value) {
    // Also optionally test local web audio synth mapping
    // Hardcoded CC 74 to cutoff, CC 71 to resonance for demo purposes
    if (synthEnabled && audioCtx) {
        if (cc === 74) {
            // Map 0-127 to 50-5000 Hz
            const freq = 50 + (value / 127) * 4950;
            filterNode.frequency.setTargetAtTime(freq, audioCtx.currentTime, 0.01);
        } else if (cc === 71) {
            // Map 0-127 to Q 0.1-20
            const q = 0.1 + (value / 127) * 20;
            filterNode.Q.setTargetAtTime(q, audioCtx.currentTime, 0.01);
        }
    }

    if (!currentOutput) return;

    const channelRaw = parseInt(midiChannelInput.value, 10);
    const channel = Math.max(1, Math.min(16, channelRaw || 1)) - 1;

    // CC message is 0xB0 (176) + channel
    const statusByte = 0xB0 + channel;

    currentOutput.send([statusByte, cc, value]);
}

// Local Storage State Management
function saveState() {
    const state = { ccControls: [], pcControls: [] };
    const knobCards = knobsGrid.querySelectorAll('.knob-card');
    knobCards.forEach(card => {
        const cc = parseInt(card.dataset.cc, 10);
        const valDisp = card.querySelector('.knob-value-display');
        const countValue = parseInt(valDisp.textContent, 10);
        state.ccControls.push({ cc, value: countValue });
    });

    const pcCards = pcGrid.querySelectorAll('.pc-card');
    pcCards.forEach(card => {
        const pc = parseInt(card.dataset.pc, 10);
        state.pcControls.push({ pc });
    });
    localStorage.setItem('midiAppConfig', JSON.stringify(state));
}

function loadState() {
    const data = localStorage.getItem('midiAppConfig');
    if (data) {
        try {
            const state = JSON.parse(data);
            if (state.ccControls) {
                state.ccControls.forEach(ctrl => createKnob(ctrl.cc, ctrl.value));
            }
            if (state.pcControls) {
                state.pcControls.forEach(ctrl => createPCButton(ctrl.pc));
            }
            return true;
        } catch (e) { console.error("Could not load state:", e); }
    }
    return false;
}

// Knob Management
function createKnob(ccNumber, initialValue = 0) {
    const card = document.createElement('div');
    card.className = 'knob-card';
    card.dataset.cc = ccNumber;

    const header = document.createElement('div');
    header.className = 'knob-card-header';

    const label = document.createElement('span');
    label.className = 'cc-label';
    label.textContent = `CC ${ccNumber}`;

    const deleteBtn = document.createElement('button');
    deleteBtn.className = 'delete-btn';
    deleteBtn.innerHTML = '×';
    deleteBtn.title = 'Remove Knob';
    deleteBtn.onclick = () => { card.remove(); saveState(); };

    header.appendChild(label);
    header.appendChild(deleteBtn);

    let currentValue = initialValue;

    const knobContainer = document.createElement('div');
    knobContainer.className = 'knob-container';

    const knobBase = document.createElement('div');
    knobBase.className = 'knob-base';

    const indicator = document.createElement('div');
    indicator.className = 'knob-indicator';

    const valueDisplay = document.createElement('div');
    valueDisplay.className = 'knob-value-display';
    valueDisplay.textContent = currentValue;

    knobBase.appendChild(indicator);
    knobContainer.appendChild(knobBase);
    knobContainer.appendChild(valueDisplay);

    card.appendChild(header);
    card.appendChild(knobContainer);

    // Knob Interaction
    let isDragging = false;
    let startY = 0;
    let startValue = 0;

    // Using a 270 degree rotation range (-135 to +135 degrees)
    const updateVisuals = (val) => {
        valueDisplay.textContent = val;
        const deg = -135 + (val / 127) * 270;
        knobBase.style.transform = `rotate(${deg}deg)`;
    };

    updateVisuals(currentValue);

    const onMouseDown = (e) => {
        isDragging = true;
        startY = e.clientY || (e.touches ? e.touches[0].clientY : 0);
        startValue = currentValue;

        document.addEventListener('mousemove', onMouseMove);
        document.addEventListener('mouseup', onMouseUp);
        document.addEventListener('touchmove', onMouseMove, { passive: false });
        document.addEventListener('touchend', onMouseUp);

        if (e.cancelable) {
            e.preventDefault();
        }
    };

    const onMouseMove = (e) => {
        if (!isDragging) return;

        const clientY = e.clientY || (e.touches ? e.touches[0].clientY : 0);
        const deltaY = startY - clientY;

        // 1 pixel = ~1 values, feels smooth
        const sensitivity = 0.8;

        let newValue = Math.round(startValue + (deltaY * sensitivity));
        newValue = Math.max(0, Math.min(127, newValue));

        if (newValue !== currentValue) {
            currentValue = newValue;
            updateVisuals(currentValue);
            // Optimization: avoid spamming Web MIDI too fast if needed, but CC is usually fine
            sendCCNumber(ccNumber, currentValue);
        }

        if (e.cancelable) {
            e.preventDefault(); // prevent scrolling while twisting the knob on mobile
        }
    };

    const onMouseUp = () => {
        isDragging = false;
        document.removeEventListener('mousemove', onMouseMove);
        document.removeEventListener('mouseup', onMouseUp);
        document.removeEventListener('touchmove', onMouseMove);
        document.removeEventListener('touchend', onMouseUp);
        saveState();
    };

    // Attach to base so you drag the knob area
    knobContainer.addEventListener('mousedown', onMouseDown);
    knobContainer.addEventListener('touchstart', onMouseDown, { passive: false });

    knobsGrid.appendChild(card);
    saveState();
}

// Program Change Logic
function sendProgramChange(pc) {
    if (!currentOutput) return;

    const channelRaw = parseInt(midiChannelInput.value, 10);
    const channel = Math.max(1, Math.min(16, channelRaw || 1)) - 1;

    const statusByte = 0xC0 + channel;
    currentOutput.send([statusByte, pc]);
}

function createPCButton(pcNumber) {
    const card = document.createElement('div');
    card.className = 'pc-card';
    card.dataset.pc = pcNumber;

    const header = document.createElement('div');
    header.className = 'knob-card-header';

    const label = document.createElement('span');
    label.className = 'cc-label';
    label.textContent = `PC ${pcNumber}`;
    label.style.color = 'var(--text-main)';
    label.style.background = 'linear-gradient(135deg, var(--accent-color), var(--accent-secondary))';

    const deleteBtn = document.createElement('button');
    deleteBtn.className = 'delete-btn';
    deleteBtn.innerHTML = '×';
    deleteBtn.title = 'Remove PC Button';
    deleteBtn.onclick = () => { card.remove(); saveState(); };

    header.appendChild(label);
    header.appendChild(deleteBtn);

    const btnContainer = document.createElement('div');
    btnContainer.style.flex = '1';
    btnContainer.style.display = 'flex';
    btnContainer.style.alignItems = 'center';
    btnContainer.style.justifyContent = 'center';

    const triggerBtn = document.createElement('button');
    triggerBtn.className = 'pc-trigger-btn';
    triggerBtn.textContent = 'SEND';

    triggerBtn.addEventListener('mousedown', () => {
        sendProgramChange(pcNumber);
        triggerBtn.style.transform = 'scale(0.9)';
    });

    triggerBtn.addEventListener('mouseup', () => {
        triggerBtn.style.transform = '';
    });

    triggerBtn.addEventListener('mouseleave', () => {
        triggerBtn.style.transform = '';
    });

    // Touch support
    triggerBtn.addEventListener('touchstart', (e) => {
        e.preventDefault();
        sendProgramChange(pcNumber);
        triggerBtn.style.transform = 'scale(0.9)';
    });

    triggerBtn.addEventListener('touchend', () => {
        triggerBtn.style.transform = '';
    });

    btnContainer.appendChild(triggerBtn);
    card.appendChild(header);
    card.appendChild(btnContainer);

    pcGrid.appendChild(card);
    saveState();
}

btnAddPc.addEventListener('click', () => {
    const pc = parseInt(pcNumberInput.value, 10);
    if (!isNaN(pc) && pc >= 0 && pc <= 127) {
        createPCButton(pc);
        pcNumberInput.value = Math.min(127, pc + 1);
    }
});

pcNumberInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
        btnAddPc.click();
    }
});

// Add Knob logic
btnAddKnob.addEventListener('click', () => {
    const cc = parseInt(ccNumberInput.value, 10);
    if (!isNaN(cc) && cc >= 0 && cc <= 127) {
        createKnob(cc);
        // increment
        ccNumberInput.value = Math.min(127, cc + 1);
    }
});

ccNumberInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
        btnAddKnob.click();
    }
});

// App init
window.addEventListener('DOMContentLoaded', () => {
    initMIDI();

    // Load state from local storage or set defaults
    const loaded = loadState();
    if (!loaded) {
        // Default common CCs: 74: Filter Cutoff, 71: Resonance
        createKnob(74);
        createKnob(71);
    }
});
