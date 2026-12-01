let grid;
let currentX, currentY;

let isAnimating = false;
let isOptionDisplayed = true;
let isNavDisabled = false;
let isHandlingNavigation = false;

let navigationCount = 0;          // moves made this day (debug stat only — no cap)
let dayEnded = false;             // true once today's day-ending has fired

const ABANDON_DAYS = 3; // The only true ending: the player does not return

// Resources — Vigor is the day's clock. Days end by depletion, enclosure,
// encounter, or the cursor exhausting itself. Never by a move count.
const RESOURCE_CAPS = { vigor: 7, clarity: 5, residue: 6 };
let resources = { ...RESOURCE_CAPS };

let journeyDayCount = 1;
let totalMoveCount = 0;
let collectedEffects = [];
let specialEncountersCount = 0;

// Accumulation tracking
let directionHistory = [];          // 'up','down','left','right' per move
let optionHistory = [];             // 1 or 2 per choice
let wrappedCount = 0;               // times player crossed an edge
let resourceThresholdsCrossed = {}; // e.g. { 'vigor_low': true }
let phraseEncounterDays = {};       // { phrase: [day1, day2, ...] } for forgetting
let dailyConditions = [];           // this day's condition keys

const visitedCells = Array.from({ length: 10 }, () =>
    Array(10).fill(false)
);

const card = document.getElementById("card");
const imgDisplay = document.getElementById("imgDisplay");
const activeImage = document.getElementById("activeImage");
const activeBackImage = document.querySelector(".card-back img");

let journeyLog = {}; // Store log by day: { 1: "text...", 2: "text...", etc }
let hauntedPhrases = []; // Phrases from previously visited cards across days

// Effects (static to cards)
const EFFECTS = {
  'warning': { color: '#3b82f6', label: 'Warning', icon: '⚠' },
  'static': { color: '#ef4444', label: 'Static', icon: '≋' },
  'entrance': { color: '#10b981', label: 'Entrance', icon: '▢' },
  'corner': { color: '#f59e0b', label: 'Corner', icon: '⌞' },
  'impression': { color: '#8b5cf6', label: 'Impression', icon: '◉' },
  'vestige': { color: '#ec4899', label: 'Vestige', icon: '◌' },
  'hexieity': { color: '#06b6d4', label: 'Hexieity', icon: '⬡' }
};

// Traces (dynamic, applied at initialization)
const TRACES = {
  'afterimage': { 
    icon: '◐',
    effect: 'doubleReveal',
    text: 'Something lingers at the edge of my peripheral vision.'
  },
  'static': { 
    icon: '≋',
    effect: 'garbledPreview',
    text: 'The signal degrades as you approach.'
  },
  'skip': { 
    icon: '⇥',
    effect: 'jumpSpace',
    text: 'Time stutters. I find myself further along.'
  },
  'loop': { 
    icon: '∞',
    effect: 'repeatChoices',
    text: 'Haven\'t I been here before?'
  },
  'void': { 
    icon: '◻',
    effect: 'blankChoice',
    text: 'Something has been redacted from the record.'
  }
};

// Disturbances (types of blockages)
const DISTURBANCES = {
  'absence': { 
    icon: '⬜', 
    adjacentText: 'There is a hole in the fabric nearby. I sense nothing.',
    revealText: 'A space that refuses to exist.'
  },
  'loop': { 
    icon: '∞', 
    adjacentText: 'I feel something like déjà vu approaching that direction.',
    revealText: 'This space loops back on itself.'
  },
  'sealed': { 
    icon: '▪', 
    adjacentText: 'Something was closed off deliberately.',
    revealText: 'A threshold I cannot cross.'
  },
  'interference': { 
    icon: '≋', 
    adjacentText: 'Static grows louder in that direction.',
    revealText: 'The signal is too corrupted here.'
  }
};

// Atmospheres (zones with thematic coloring)
const ATMOSPHERES = {
  'liminal': {
    prefix: 'In the between-space,',
    suffix: 'as if suspended.',
    mood: 'I feel unmoored.'
  },
  'residual': {
    prefix: 'Among the remnants,',
    suffix: 'like an echo.',
    mood: 'Something recent happened here.'
  },
  'potential': {
    prefix: 'Where futures branch,',
    suffix: 'but unrealized.',
    mood: 'This could have been different.'
  },
  'archive': {
    prefix: 'In the documented past,',
    suffix: 'preserved imperfectly.',
    mood: 'Memory distorts with each recall.'
  }
};

// Manifestations
const MANIFESTATIONS = {
  'threshold': {
    prompt: 'I stand at a boundary between what was and what might be.',
    choices: [
      { text: 'Cross over', outcome: 'revealAdjacent' },
      { text: 'Turn back', outcome: 'addMove' }
    ]
  },
  'echo': {
    prompt: 'Something from elsewhere on the territory reaches me.',
    choices: [
      { text: 'Listen closely', outcome: 'previewRandom' },
      { text: 'Ignore it', outcome: 'none' }
    ]
  },
  'testimony': {
    prompt: 'A fragmented message appears before you.',
    choices: [
      { text: 'Record it', outcome: 'addToLog' },
      { text: 'Let it fade', outcome: 'none' }
    ]
  },
  'offering': {
    prompt: 'Something offers a trade.',
    choices: [
      { text: 'Accept', outcome: 'tradeMovesForVision' },
      { text: 'Decline', outcome: 'none' }
    ]
  }
};

// ==============================
// Item / Inventory System
// ==============================

const ITEMS = {
    fragment: {
        icon: '◈', name: 'The Fragment',
        states: ['fragment', 'shard'],
        stateIcons: { fragment: '◈', shard: '◈̶' },
        maxStack: 1
    },
    signal: {
        icon: '◎', name: 'The Signal',
        states: ['signal'],
        stateIcons: { signal: '◎' },
        maxStack: 1, consumable: true
    },
    impression: {
        icon: '◐', name: 'The Impression',
        states: ['impression_1', 'impression_2', 'impression_3'],
        stateIcons: { impression_1: '◐', impression_2: '◑', impression_3: '●' },
        maxStack: 1
    },
    threshold_object: {
        icon: '▣', name: 'The Threshold Object',
        states: ['threshold_object'],
        stateIcons: { threshold_object: '▣' },
        maxStack: 1, consumable: true
    },
    residue_item: {
        icon: '◉', name: 'The Residue',
        states: ['residue_item'],
        stateIcons: { residue_item: '◉' },
        maxStack: 1
    }
};

// Player inventory: { itemKey: currentState } or null if not held
let inventory = {
    fragment: null,
    signal: null,
    impression: null,
    threshold_object: null,
    residue_item: null
};

// Item interaction cells placed this day: { "x,y": itemKey }
let itemCollectionCells = {};   // cells where items can be picked up
let itemInteractionCells = {};  // cells where items can be used

// Journey depth — hidden accumulation score
let journeyDepth = 0;

// Active world states triggered by items
function defaultWorldState() {
    return {
        insightActive: false,
        thirdChoiceActive: false,
        thirdChoiceMovesLeft: 0,
        voiceActive: false,
        fragmentWordDrop: false,
        residueSlowDegradation: false,
        paletteStage: 0,
        cardbackStage: 0,
        hauntBonusActive: false,
        lastDayEnd: null,        // { reason, resource?, phrase?, day } — how today ended
        dayResidue: null,        // yesterday's lastDayEnd, applied to today's generation
        inheritedImpressionStage: null, // phantom prior: Impression arrives already deepened
        takenFragments: [],      // words the visitor has kept: { word, phrase, day }
        liveCells: [],           // "x,y" keys of élan-charged cards today
    };
}
let worldState = defaultWorldState();
let appliedTraces = {};      // { "x,y": traceKey }
let atmosphereZones = [];    // [{ id, cells, atmosphere }]
let manifestationCells = {}; // { "x,y": manifestationType }
let previousChoices = null;  // For loop trace

// ==============================
// Persistence / Save System
// ==============================

function saveJourney() {
    // Get current day's log text
    const embracedList = document.getElementById("embracedPhrases");
    const currentDayHeader = embracedList.querySelector(`#day-${journeyDayCount}-header`);
    
    if (currentDayHeader && currentDayHeader.nextSibling) {
        let dayText = "";
        let node = currentDayHeader.nextSibling;
        
        while (node && !node.id?.startsWith('day-')) {
            if (node.nodeType === Node.TEXT_NODE) {
                dayText += node.textContent;
            } else if (node.textContent) {
                dayText += node.textContent;
            }
            node = node.nextSibling;
        }
        
        journeyLog[journeyDayCount] = dayText;
    }
    
    const saveData = {
        seed: getTodaysSeed(),
        currentPosition: [currentX, currentY],
        visitedCells: visitedCells,
        navigationCount: navigationCount,
        dayMovesUsed: dayEnded,
        lastVisitDate: getLocalDateString(),
        journeyDayCount: journeyDayCount,
        journeyLog: journeyLog,
        resources: resources,
        appliedTraces: appliedTraces,
        atmosphereZones: atmosphereZones,
        manifestationCells: manifestationCells,
        previousChoices: previousChoices,
        hauntedPhrases: hauntedPhrases,
        phraseEncounterDays: phraseEncounterDays,
        totalMoveCount: totalMoveCount,
        collectedEffects: collectedEffects,
        specialEncountersCount: specialEncountersCount,
        directionHistory: directionHistory,
        optionHistory: optionHistory,
        wrappedCount: wrappedCount,
        resourceThresholdsCrossed: resourceThresholdsCrossed,
        inventory: inventory,
        itemCollectionCells: itemCollectionCells,
        itemInteractionCells: itemInteractionCells,
        journeyDepth: journeyDepth,
        worldState: worldState
    };
    
    localStorage.setItem('spiritScriptsJourney', JSON.stringify(saveData));
    console.log("Journey saved", saveData);
}

function loadJourney() {
    const saved = localStorage.getItem('spiritScriptsJourney');
    if (!saved) return null;
    
    try {
        const saveData = JSON.parse(saved);
        console.log("Journey loaded", saveData);
        return saveData;
    } catch (e) {
        console.error("Failed to load save:", e);
        return null;
    }
}

function getLocalDateString() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}

function checkAbandon(saveData) {
    const lastVisitStr = saveData.lastVisitDate;
    const todayStr = getLocalDateString();
    if (!lastVisitStr) return false;
    
    const last = new Date(lastVisitStr + 'T12:00:00'); // noon local to avoid DST edge cases
    const today = new Date(todayStr + 'T12:00:00');
    const daysSince = Math.round((today - last) / (1000*60*60*24));
    
    console.log(`Days since last visit: ${daysSince}`);
    
    if (daysSince >= ABANDON_DAYS) {
        showAbandonmentScreen(saveData);
        return true;
    }
    
    return false;
}

function showAbandonmentScreen(saveData) {
    document.getElementById("controls").classList.remove("visible");
    document.getElementById("options").style.display = "none";
    document.getElementById("contentWrapper").style.display = "none";
    document.getElementById("imgDisplay").style.display = "none";
    
    const embracedList = document.getElementById("embracedPhrases");
    embracedList.innerHTML = '';
    
    const abandonMsg = document.createElement("li");
    abandonMsg.style.fontWeight = "bold";
    abandonMsg.style.marginTop = "20px";
    abandonMsg.textContent = "I was gone too long. The path has closed behind me. The territory has forgotten me. ";
    embracedList.appendChild(abandonMsg);
    
    setTimeout(() => {
        clearJourney();
        location.reload();
    }, 5000);
}

function clearJourney() {
    localStorage.removeItem('spiritScriptsJourney');
    console.log("Journey cleared");
}

function resetDailyMoves() {
    navigationCount = 0;
    dayEnded = false;
    updateNavigationCounter();
}

// Rest between days — mercy, not reward. Resources return to their caps,
// except where the previous day's ending leaves a residue.
function restResources(lastDayEnd) {
    const restored = { ...RESOURCE_CAPS };
    if (lastDayEnd && lastDayEnd.reason === 'depletion' && lastDayEnd.resource) {
        // What ran out does not fully come back
        restored[lastDayEnd.resource] = Math.max(1, Math.round(RESOURCE_CAPS[lastDayEnd.resource] * 0.6));
    }
    resources = restored;
}

// ==============================
// Data Loading
// ==============================

// Seeded random number generator
function seededRandom(seed) {
    let state = seed;
    return function() {
        state = (state * 1664525 + 1013904223) % 4294967296;
        return state / 4294967296;
    };
}

// Get today's date as a seed
function getTodaysSeed() {
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth() + 1;
    const day = now.getDate();
    return year * 10000 + month * 100 + day;
}

// Parse effects from CSV string
function parseEffects(effectsString) {
  if (!effectsString || effectsString.trim() === '') return [];
  return effectsString.split(',').map(e => e.trim().toLowerCase()).filter(e => e);
}

async function loadData() {
    try {
        // Check for existing save
        const saveData = loadJourney();
        
        if (saveData) {
            // Legacy saves from the run-ending era: journeys no longer terminate.
            // Treat a terminated save as a completed day and carry on.
            if (saveData.journeyTerminated) {
                delete saveData.journeyTerminated;
                delete saveData.terminationReason;
                saveData.dayMovesUsed = true;
            }
            
            // Check if abandoned
            if (checkAbandon(saveData)) {
                return;
            }
            
            // Check if new day
            const today = getLocalDateString();
            const isNewDay = saveData.lastVisitDate !== today;
            
            if (isNewDay) {
                console.log("New day - fresh world with today's seed");
                journeyDayCount = (saveData.journeyDayCount || 1) + 1;
                resetDailyMoves();
                
                // Reset visited cells for the new day's fresh world
                for (let y = 0; y < 10; y++)
                    for (let x = 0; x < 10; x++)
                        visitedCells[y][x] = false;
                
                // Rest: resources return, shaped by how yesterday ended
                const prevWorld = saveData.worldState || {};
                restResources(prevWorld.lastDayEnd);
                const carriedResidue = prevWorld.lastDayEnd || null;
                journeyLog = saveData.journeyLog || {};
                hauntedPhrases = saveData.hauntedPhrases || [];
                phraseEncounterDays = saveData.phraseEncounterDays || {};
                totalMoveCount = saveData.totalMoveCount || 0;
                collectedEffects = saveData.collectedEffects || [];
                specialEncountersCount = saveData.specialEncountersCount || 0;
                directionHistory = saveData.directionHistory || [];
                optionHistory = saveData.optionHistory || [];
                wrappedCount = saveData.wrappedCount || 0;
                resourceThresholdsCrossed = {}; // reset each day
                inventory = saveData.inventory || { fragment: null, signal: null, impression: null, threshold_object: null, residue_item: null };
                journeyDepth = saveData.journeyDepth || 0;
                worldState = Object.assign(defaultWorldState(), saveData.worldState || {});
                // Reset per-day world states
                worldState.insightActive = false;
                worldState.thirdChoiceActive = false;
                worldState.thirdChoiceMovesLeft = 0;
                worldState.hauntBonusActive = false;
                worldState.dayResidue = carriedResidue;   // consumed by today's generation
                worldState.lastDayEnd = null;
                worldState.inheritedImpressionStage = null;
                // Item cells regenerate each day
                itemCollectionCells = {};
                itemInteractionCells = {};
                
                // Load data and start a new world with today's seed (pass null saveData so seed regenerates)
                const response = await fetch("spiritscripts/assets/data.json");
                if (!response.ok) throw new Error(`HTTP error! Status: ${response.status}`);
                const data = await response.json();
                if (!Array.isArray(data) || data.length < 100) throw new Error("Insufficient data.");
                
                initializeWithData(data, null); // null = fresh seed + fresh world
                
                // Show awakening message and daily conditions
                setTimeout(() => {
                    const embracedList = document.getElementById("embracedPhrases");
                    
                    const awokenLi = document.createElement("li");
                    awokenLi.style.fontStyle = "italic";
                    embracedList.appendChild(awokenLi);
                    
                    const seed = getTodaysSeed();
                    dailyConditions = generateDailyConditions(seed);
                    const conditionTexts = dailyConditions.map(k => CONDITIONS[k].opening);
                    
                    // The opening carries the residue of how yesterday released me
                    const RESIDUE_OPENINGS = {
                        depletion: [
                            "I return with less than I left with. Whatever ran out has not fully come back. The territory does not seem to mind.",
                            "Something in me did not rest all the way. I am perceptible again, but thinner than before."
                        ],
                        enclosure: [
                            "I return, and the walls have followed. Whatever closed around me yesterday has not quite opened.",
                            "The territory remembers holding me. It has arranged itself to do so again."
                        ],
                        encounter: [
                            "What met me yesterday has not finished with me. I return into the after of it.",
                            "I come back into a territory that has been waiting. Something here still has my attention, or I have its."
                        ],
                        cursor: [
                            "I followed the pull to its end, and the territory has opened for it. I return into something more willing.",
                            "I rested at the place where nothing drew me on. Now something does again. The territory offers more than it did."
                        ]
                    };
                    const residueKey = carriedResidue && carriedResidue.reason;
                    const awakening = residueKey && RESIDUE_OPENINGS[residueKey]
                        ? pickFrom(RESIDUE_OPENINGS[residueKey])
                        : pickFrom([
                            "I become perceptible to the territory again. It has continued without me.",
                            "The interval is over. I do not know what passed in it. The territory does.",
                            "I return to something that did not stop while I was absent from it.",
                            "Something resumes. I am not sure I initiated it."
                        ]);
                    
                    typeText(awokenLi, awakening + " ", 25).then(() => {
                        if (conditionTexts.length > 0) {
                            const condLi = document.createElement("li");
                            condLi.style.fontStyle = "italic";
                            embracedList.appendChild(condLi);
                            typeText(condLi, conditionTexts[0] + " ", 22);
                        }
                    });
                }, 400);
                
                return;
            } else {
                // Same day
                console.log("Same day - checking if moves exhausted");
                journeyDayCount = saveData.journeyDayCount || 1;
                navigationCount = saveData.navigationCount || 0;
                
                // If day already completed, show end screen immediately
                if (saveData.dayMovesUsed) {
                    console.log("Day already complete - showing end screen");
                    // Still need to load the grid to show the end screen properly
                    const response = await fetch("spiritscripts/assets/data.json");
                    const data = await response.json();
                    
                    // Restore all state needed for the end screen
                    journeyLog = saveData.journeyLog || {};
                    resources = saveData.resources || { ...RESOURCE_CAPS };
                    journeyDayCount = saveData.journeyDayCount || 1;
                    navigationCount = saveData.navigationCount || 0;
                    dayEnded = true;
                    hauntedPhrases = saveData.hauntedPhrases || [];
                    phraseEncounterDays = saveData.phraseEncounterDays || {};
                    totalMoveCount = saveData.totalMoveCount || 0;
                    collectedEffects = saveData.collectedEffects || [];
                    specialEncountersCount = saveData.specialEncountersCount || 0;
                    directionHistory = saveData.directionHistory || [];
                    optionHistory = saveData.optionHistory || [];
                    wrappedCount = saveData.wrappedCount || 0;
                    resourceThresholdsCrossed = saveData.resourceThresholdsCrossed || {};
                    inventory = saveData.inventory || { fragment: null, signal: null, impression: null, threshold_object: null, residue_item: null };
                    itemCollectionCells = saveData.itemCollectionCells || {};
                    itemInteractionCells = saveData.itemInteractionCells || {};
                    journeyDepth = saveData.journeyDepth || 0;
                    worldState = Object.assign(defaultWorldState(), saveData.worldState || {});
                    
                    // contentWrapper no longer used for end screen (overlay injected on body)
                    initializeWithData(data, saveData, true); // Pass skipDisplay flag
                    return;
                }
            }
            
            // Restore resources
            resources = saveData.resources || { ...RESOURCE_CAPS };
            journeyLog = saveData.journeyLog || {};
            hauntedPhrases = saveData.hauntedPhrases || [];
            phraseEncounterDays = saveData.phraseEncounterDays || {};
            totalMoveCount = saveData.totalMoveCount || 0;
            collectedEffects = saveData.collectedEffects || [];
            specialEncountersCount = saveData.specialEncountersCount || 0;
            directionHistory = saveData.directionHistory || [];
            optionHistory = saveData.optionHistory || [];
            wrappedCount = saveData.wrappedCount || 0;
            resourceThresholdsCrossed = saveData.resourceThresholdsCrossed || {};
            inventory = saveData.inventory || { fragment: null, signal: null, impression: null, threshold_object: null, residue_item: null };
            itemCollectionCells = saveData.itemCollectionCells || {};
            itemInteractionCells = saveData.itemInteractionCells || {};
            journeyDepth = saveData.journeyDepth || 0;
            worldState = Object.assign(defaultWorldState(), saveData.worldState || {});
        }
        
        const response = await fetch("spiritscripts/assets/data.json");
        if (!response.ok) {
            throw new Error(`HTTP error! Status: ${response.status}`);
        }

        const data = await response.json();

        if (!Array.isArray(data) || data.length < 100) {
            throw new Error("Insufficient data for a 10x10 grid.");
        }

        initializeWithData(data, saveData);

    } catch (error) {
        console.error("Failed to load JSON:", error);
    }
}

function initializeWithData(data, saveData = null, skipDisplay = false) {
    grid = Array.from({ length: 10 }, (_, row) =>
        Array.from({ length: 10 }, (_, col) => {
            const item = data[row * 10 + col];
            if (item.effects) {
                item.parsedEffects = parseEffects(item.effects);
            } else {
                item.parsedEffects = [];
            }
            return item;
        })
    );

    // Use saved seed or generate new one
    const seed = saveData ? saveData.seed : getTodaysSeed();
    const random = seededRandom(seed);

    // ── Always run full deterministic world generation from the seed ──
    // This guarantees blockages, resources, etc. are identical on every load.

    // ── Cellular automaton cave generation for blockages ──
    // Seed ~42% of cells as initially blocked, then iterate to form organic clusters
    const INITIAL_DENSITY = 0.42;
    const CA_ITERATIONS = 4;
    const BIRTH_THRESHOLD = 5;   // dead cell with 5+ blocked neighbours becomes blocked
    const SURVIVAL_THRESHOLD = 4; // blocked cell with <4 blocked neighbours clears

    // Initialise raw blocked map (toroidal: wraps at edges)
    let blockedMap = Array.from({ length: 10 }, () =>
        Array.from({ length: 10 }, () => random() < INITIAL_DENSITY)
    );

    // CA iterations
    for (let iter = 0; iter < CA_ITERATIONS; iter++) {
        const next = Array.from({ length: 10 }, () => Array(10).fill(false));
        for (let y = 0; y < 10; y++) {
            for (let x = 0; x < 10; x++) {
                let neighbours = 0;
                for (let dy = -1; dy <= 1; dy++) {
                    for (let dx = -1; dx <= 1; dx++) {
                        if (dx === 0 && dy === 0) continue;
                        const nx = (x + dx + 10) % 10;
                        const ny = (y + dy + 10) % 10;
                        if (blockedMap[ny][nx]) neighbours++;
                    }
                }
                if (blockedMap[y][x]) {
                    next[y][x] = neighbours >= SURVIVAL_THRESHOLD;
                } else {
                    next[y][x] = neighbours >= BIRTH_THRESHOLD;
                }
            }
        }
        blockedMap = next;
    }

    // Apply blockedMap to grid — assign disturbance types
    const disturbanceTypes = Object.keys(DISTURBANCES);
    let numBlocked = 0;
    for (let y = 0; y < 10; y++) {
        for (let x = 0; x < 10; x++) {
            if (blockedMap[y][x]) {
                const disturbanceType = disturbanceTypes[Math.floor(random() * disturbanceTypes.length)];
                grid[y][x].isBlocked = true;
                grid[y][x].disturbanceType = disturbanceType;
                numBlocked++;
            }
        }
    }
    
    // Enforce minimum blockage — add random scattered cells if CA produced too few
    const MIN_BLOCKED = 12;
    let minAttempts = 0;
    while (numBlocked < MIN_BLOCKED && minAttempts < 200) {
        minAttempts++;
        const x = Math.floor(random() * 10);
        const y = Math.floor(random() * 10);
        if (!grid[y][x].isBlocked) {
            const disturbanceType = disturbanceTypes[Math.floor(random() * disturbanceTypes.length)];
            grid[y][x].isBlocked = true;
            grid[y][x].disturbanceType = disturbanceType;
            numBlocked++;
        }
    }

    // Apply traces (into a temp object first; overwritten by save if present)
    const generatedTraces = {};
    const numTraces = Math.floor(random() * 4) + 5;
    const traceTypes = Object.keys(TRACES);
    let tracesApplied = 0;
    while (tracesApplied < numTraces) {
        const x = Math.floor(random() * 10);
        const y = Math.floor(random() * 10);
        const key = `${x},${y}`;
        if (!grid[y][x].isBlocked && !generatedTraces[key]) {
            generatedTraces[key] = traceTypes[Math.floor(random() * traceTypes.length)];
            tracesApplied++;
        }
    }

    // Generate atmospheres — pick type first, then grow cells avoiding blocked
    const generatedAtmospheres = [];
    const atmosphereTypes = Object.keys(ATMOSPHERES);
    const usedAtmosphereTypes = new Set();
    
    for (let i = 0; i < 3; i++) {
        // Pick a unique atmosphere type for this zone
        const availableTypes = atmosphereTypes.filter(t => !usedAtmosphereTypes.has(t));
        const atmosphereType = availableTypes[Math.floor(random() * availableTypes.length)];
        usedAtmosphereTypes.add(atmosphereType);
        
        const zoneSize = Math.floor(random() * 5) + 4;
        let startX, startY;
        // Find a non-blocked start cell
        do {
            startX = Math.floor(random() * 10);
            startY = Math.floor(random() * 10);
        } while (grid[startY][startX].isBlocked);
        
        const cells = [[startX, startY]];
        const visited = new Set([`${startX},${startY}`]);
        let attempts = 0;
        while (cells.length < zoneSize && attempts < 50) {
            attempts++;
            const [baseX, baseY] = cells[Math.floor(random() * cells.length)];
            const directions = [[-1,0],[1,0],[0,-1],[0,1]];
            const [dx, dy] = directions[Math.floor(random() * 4)];
            const newX = (baseX + dx + 10) % 10;
            const newY = (baseY + dy + 10) % 10;
            const key = `${newX},${newY}`;
            // Skip blocked cells
            if (!visited.has(key) && !grid[newY][newX].isBlocked) {
                cells.push([newX, newY]);
                visited.add(key);
            }
        }
        generatedAtmospheres.push({ id: `zone_${i}`, cells, atmosphere: atmosphereType });
    }

    // Place manifestations (into temp; overwritten by save if present)
    const generatedManifestations = {};
    const numManifestations = Math.floor(random() * 2) + 2;
    const manifestationTypes = Object.keys(MANIFESTATIONS);
    let manifestationsPlaced = 0;
    while (manifestationsPlaced < numManifestations) {
        const x = Math.floor(random() * 10);
        const y = Math.floor(random() * 10);
        const key = `${x},${y}`;
        if (!grid[y][x].isBlocked && !generatedManifestations[key]) {
            generatedManifestations[key] = manifestationTypes[Math.floor(random() * manifestationTypes.length)];
            manifestationsPlaced++;
        }
    }

    // Place resource cells
    const totalCells = 100 - numBlocked;
    const vigorCells   = Math.floor(totalCells * 0.15);
    const clarityCells = Math.floor(totalCells * 0.10);
    const residueCells = Math.floor(totalCells * 0.12);
    let resourcesPlaced = { vigor: 0, clarity: 0, residue: 0 };
    while (resourcesPlaced.vigor < vigorCells) {
        const x = Math.floor(random() * 10); const y = Math.floor(random() * 10);
        if (!grid[y][x].isBlocked && !grid[y][x].hasVigor) { grid[y][x].hasVigor = 3; resourcesPlaced.vigor++; }
    }
    while (resourcesPlaced.clarity < clarityCells) {
        const x = Math.floor(random() * 10); const y = Math.floor(random() * 10);
        if (!grid[y][x].isBlocked && !grid[y][x].hasClarity) { grid[y][x].hasClarity = 2; resourcesPlaced.clarity++; }
    }
    while (resourcesPlaced.residue < residueCells) {
        const x = Math.floor(random() * 10); const y = Math.floor(random() * 10);
        if (!grid[y][x].isBlocked && !grid[y][x].hasResidue) { grid[y][x].hasResidue = 2; resourcesPlaced.residue++; }
    }

    // Determine starting position
    let startX, startY;
    do {
        startX = Math.floor(random() * 10);
        startY = Math.floor(random() * 10);
    } while (grid[startY][startX].isBlocked);

    // ── Apply generated world as defaults ──
    appliedTraces      = generatedTraces;
    atmosphereZones    = generatedAtmospheres;
    manifestationCells = generatedManifestations;
    currentX = startX;
    currentY = startY;

    // ── Generate item collection cells (after world is applied so traces/atmospheres are set) ──
    const generatedItemCells = {};
    const generatedInteractionCells = {};
    
    const itemCandidates = {
        fragment:         (x, y) => !!appliedTraces[`${x},${y}`],
        signal:           (x, y) => getAtmosphereTypeAt(x, y) === 'liminal',
        impression:       (x, y) => !!(grid[y][x].hasVigor || grid[y][x].hasClarity || grid[y][x].hasResidue),
        threshold_object: (x, y) => !!manifestationCells[`${x},${y}`],
        residue_item:     (x, y) => !!(phraseEncounterDays[grid[y][x]?.phrase]?.length > 0)
    };
    
    Object.keys(ITEMS).forEach(itemKey => {
        if (random() > 0.65) return; // not every item appears every day
        for (let attempt = 0; attempt < 30; attempt++) {
            const x = Math.floor(random() * 10);
            const y = Math.floor(random() * 10);
            const key = `${x},${y}`;
            if (!grid[y][x].isBlocked && !generatedItemCells[key] && !generatedInteractionCells[key] && itemCandidates[itemKey](x, y)) {
                generatedItemCells[key] = itemKey;
                break;
            }
        }
    });
    
    Object.keys(ITEMS).forEach(itemKey => {
        for (let attempt = 0; attempt < 40; attempt++) {
            const x = Math.floor(random() * 10);
            const y = Math.floor(random() * 10);
            const key = `${x},${y}`;
            if (!grid[y][x].isBlocked && !generatedItemCells[key] && !generatedInteractionCells[key] && !manifestationCells[key]) {
                generatedInteractionCells[key] = itemKey;
                break;
            }
        }
    });

    itemCollectionCells  = generatedItemCells;
    itemInteractionCells = generatedInteractionCells;

    // ── Apply daily conditions ──
    const seed2 = saveData ? saveData.seed : getTodaysSeed();
    dailyConditions = generateDailyConditions(seed2);
    
    dailyConditions.forEach(conditionKey => {
        const cond = CONDITIONS[conditionKey];
        
        if (cond.traceBonus) {
            // Add 2-3 extra traces of the bonus type
            const extraCount = 2 + Math.floor(random() * 2);
            let placed = 0;
            let attempts = 0;
            while (placed < extraCount && attempts < 40) {
                attempts++;
                const x = Math.floor(random() * 10);
                const y = Math.floor(random() * 10);
                const key = `${x},${y}`;
                if (!grid[y][x].isBlocked && !appliedTraces[key]) {
                    appliedTraces[key] = cond.traceBonus;
                    placed++;
                }
            }
        }
        
        if (cond.disturbanceBonus) {
            // Add 3-4 extra blocked cells (disturbances) in a cluster
            let cx = Math.floor(random() * 10);
            let cy = Math.floor(random() * 10);
            const extra = 3 + Math.floor(random() * 2);
            for (let i = 0; i < extra; i++) {
                if (!grid[cy][cx].isBlocked) {
                    const dt = Object.keys(DISTURBANCES)[Math.floor(random() * Object.keys(DISTURBANCES).length)];
                    grid[cy][cx].isBlocked = true;
                    grid[cy][cx].disturbanceType = dt;
                }
                const dirs = [[-1,0],[1,0],[0,-1],[0,1]];
                const [dx, dy] = dirs[Math.floor(random() * 4)];
                cx = (cx + dx + 10) % 10;
                cy = (cy + dy + 10) % 10;
            }
        }
        
        if (cond.resourceBonus) {
            // Add 3-4 extra resource cells
            const extra = 3 + Math.floor(random() * 2);
            const types = ['hasVigor', 'hasClarity', 'hasResidue'];
            const amounts = { hasVigor: 3, hasClarity: 2, hasResidue: 2 };
            for (let i = 0; i < extra; i++) {
                let attempts = 0;
                while (attempts < 20) {
                    attempts++;
                    const x = Math.floor(random() * 10);
                    const y = Math.floor(random() * 10);
                    if (!grid[y][x].isBlocked) {
                        const t = types[Math.floor(random() * types.length)];
                        if (!grid[y][x][t]) { grid[y][x][t] = amounts[t]; break; }
                    }
                }
            }
        }
        
        if (cond.atmosphereBonus) {
            // Expand each existing atmosphere zone by 2 cells
            atmosphereZones.forEach(zone => {
                let expanded = 0;
                let attempts = 0;
                while (expanded < 2 && attempts < 20) {
                    attempts++;
                    const [bx, by] = zone.cells[Math.floor(random() * zone.cells.length)];
                    const dirs = [[-1,0],[1,0],[0,-1],[0,1]];
                    const [dx, dy] = dirs[Math.floor(random() * 4)];
                    const nx = (bx + dx + 10) % 10;
                    const ny = (by + dy + 10) % 10;
                    const key = `${nx},${ny}`;
                    if (!grid[ny][nx].isBlocked && !zone.cells.some(([cx,cy]) => cx===nx && cy===ny)) {
                        zone.cells.push([nx, ny]);
                        expanded++;
                    }
                }
            });
        }
        
        if (cond.hauntBonus) {
            // Increase false memory chance for this day and boost haunting probability
            // Flag it so logAffirmation and buildHauntingText can check
            worldState.hauntBonusActive = true;
        }
    });

    // ── Residue of yesterday's ending — how you were released shapes what you return to ──
    const residue = worldState.dayResidue;
    if (residue) {
        console.log('[RESIDUE] carrying forward:', residue.reason);
        if (residue.reason === 'enclosure') {
            // The walls follow: an extra disturbance cluster, near the start
            let cx = startX, cy = startY;
            const dirs = [[-1,0],[1,0],[0,-1],[0,1]];
            for (let i = 0; i < 6; i++) {
                const [dx, dy] = dirs[Math.floor(random() * 4)];
                cx = (cx + dx + 10) % 10; cy = (cy + dy + 10) % 10;
                if ((cx !== startX || cy !== startY) && !grid[cy][cx].isBlocked && random() < 0.7) {
                    grid[cy][cx].isBlocked = true;
                    grid[cy][cx].disturbanceType = disturbanceTypes[Math.floor(random() * disturbanceTypes.length)];
                }
            }
        }
        if (residue.reason === 'cursor') {
            // Following the pull to its end opens the territory: extra resource nodes
            const types = ['hasVigor', 'hasClarity', 'hasResidue'];
            const amounts = { hasVigor: 3, hasClarity: 2, hasResidue: 2 };
            for (let i = 0; i < 4; i++) {
                for (let a = 0; a < 20; a++) {
                    const x = Math.floor(random() * 10), y = Math.floor(random() * 10);
                    if (!grid[y][x].isBlocked) {
                        const t = types[Math.floor(random() * 3)];
                        if (!grid[y][x][t]) { grid[y][x][t] = amounts[t]; break; }
                    }
                }
            }
        }
        if (residue.reason === 'encounter') {
            // The encounter seeds the next day: the territory is more haunted,
            // and one more thing will meet you
            worldState.hauntBonusActive = true;
            const mTypes = Object.keys(MANIFESTATIONS);
            for (let a = 0; a < 40; a++) {
                const x = Math.floor(random() * 10), y = Math.floor(random() * 10);
                const key = `${x},${y}`;
                if (!grid[y][x].isBlocked && !manifestationCells[key] && (x !== startX || y !== startY)) {
                    manifestationCells[key] = mTypes[Math.floor(random() * mTypes.length)];
                    break;
                }
            }
        }
        // depletion residue is applied at rest (restResources) — the thing that ran out comes back short
    }

    // ── Generational debt: a phantom prior player ──
    // Some days you inherit a territory someone has already moved through.
    if (random() < 0.3) {
        const kind = Math.floor(random() * 3);
        if (kind === 0) {
            // An Impression that arrives already deepened — someone got it halfway
            const impKey = Object.keys(itemCollectionCells).find(k => itemCollectionCells[k] === 'impression');
            if (impKey && !hasItem('impression')) worldState.inheritedImpressionStage = 'impression_2';
        } else if (kind === 1) {
            // A resource node already half-drained
            for (let a = 0; a < 40; a++) {
                const x = Math.floor(random() * 10), y = Math.floor(random() * 10);
                const c = grid[y][x];
                const t = ['hasVigor','hasClarity','hasResidue'].find(k => c[k]);
                if (t) { c[t] = Math.max(1, Math.floor(c[t] / 2)); c.inherited = true; break; }
            }
        } else {
            // A phrase you have never written, already in the record — the first time
            // you reach it the script will say "I have written this before"
            // Pick deterministically (seeded), independent of play state, so reloads agree
            let target = null;
            for (let a = 0; a < 40 && !target; a++) {
                const x = Math.floor(random() * 10), y = Math.floor(random() * 10);
                if (grid[y][x].phrase && !grid[y][x].isBlocked) target = grid[y][x].phrase;
            }
            if (target && !hauntedPhrases.includes(target)) {
                hauntedPhrases.push(target);
                phraseEncounterDays[target] = [Math.max(1, journeyDayCount - 2)];
            }
        }
    }

    // ── Élan: some cards, some days, are live ──
    const live = [];
    for (let y = 0; y < 10; y++) for (let x = 0; x < 10; x++) {
        if (!grid[y][x].isBlocked && random() < 0.15) live.push(`${x},${y}`);
    }
    worldState.liveCells = live;

    // ── If loading a save, overlay saved state on top ──
    if (saveData) {
        console.log("Restoring from save...");
        currentX = saveData.currentPosition[0];
        currentY = saveData.currentPosition[1];

        for (let y = 0; y < 10; y++) {
            for (let x = 0; x < 10; x++) {
                visitedCells[y][x] = saveData.visitedCells[y][x];
            }
        }

        // Restore dynamic overlays from save (player may have altered these)
        appliedTraces      = saveData.appliedTraces      || generatedTraces;
        atmosphereZones    = saveData.atmosphereZones    || generatedAtmospheres;
        manifestationCells = saveData.manifestationCells || generatedManifestations;
        previousChoices    = saveData.previousChoices    || null;
        totalMoveCount     = saveData.totalMoveCount     || totalMoveCount;
        collectedEffects   = saveData.collectedEffects   || collectedEffects;
        specialEncountersCount = saveData.specialEncountersCount || specialEncountersCount;
        directionHistory   = saveData.directionHistory   || directionHistory;
        optionHistory      = saveData.optionHistory      || optionHistory;
        wrappedCount       = saveData.wrappedCount       || wrappedCount;
        phraseEncounterDays = saveData.phraseEncounterDays || phraseEncounterDays;
        resourceThresholdsCrossed = saveData.resourceThresholdsCrossed || resourceThresholdsCrossed;
        inventory = saveData.inventory || inventory;
        itemCollectionCells = saveData.itemCollectionCells || itemCollectionCells;
        itemInteractionCells = saveData.itemInteractionCells || itemInteractionCells;
        journeyDepth = saveData.journeyDepth || journeyDepth;
        worldState = Object.assign(defaultWorldState(), worldState, saveData.worldState || {});

        // Strip resources from already-visited cells (consumed during play)
        for (let y = 0; y < 10; y++) {
            for (let x = 0; x < 10; x++) {
                if (visitedCells[y][x]) {
                    grid[y][x].hasVigor   = null;
                    grid[y][x].hasClarity = null;
                    grid[y][x].hasResidue = null;
                }
            }
        }

        // Restore log
        if (saveData.log) {
            document.getElementById("embracedPhrases").innerText = saveData.log;
        }
    }

    initializeMiniGrid();
    updateNavigationCounter();
    updateResourceDisplay();

    initializeMiniGrid();
    updateNavigationCounter();
    updateResourceDisplay();

    console.log("Initialization complete. Grid:", grid, "Position:", currentX, currentY);
    
    // Restore all previous days' logs
    const embracedList = document.getElementById("embracedPhrases");
    embracedList.innerHTML = '';
    
    Object.keys(journeyLog).sort((a, b) => parseInt(a) - parseInt(b)).forEach(day => {
        const dayHeader = document.createElement("div");
        dayHeader.id = `day-${day}-header`;
        dayHeader.style.fontWeight = "bold";
        dayHeader.style.marginTop = day === "1" ? "0" : "15px";
        dayHeader.style.marginBottom = "5px";
        dayHeader.textContent = `Day ${day}:`;
        embracedList.appendChild(dayHeader);
        
        const dayContent = document.createElement("span");
        dayContent.textContent = journeyLog[day];
        embracedList.appendChild(dayContent);
    });
    
    // Add current day header if not already present
    if (!journeyLog[journeyDayCount]) {
        const dayHeader = document.createElement("div");
        dayHeader.id = `day-${journeyDayCount}-header`;
        dayHeader.style.fontWeight = "bold";
        dayHeader.style.marginTop = journeyDayCount === 1 ? "0" : "15px";
        dayHeader.style.marginBottom = "5px";
        dayHeader.textContent = `Day ${journeyDayCount}:`;
        embracedList.appendChild(dayHeader);
        
        if (!saveData || !saveData.dayMovesUsed) {
            const awakening = document.createElement("li");
            awakening.style.fontStyle = "italic";
            
            if (journeyDayCount === 1) {
                awakening.textContent = "I enter the territory and begin my journey. ";
            } else {
                awakening.textContent = "I awaken, and continue my journey. ";
            }
            
            embracedList.appendChild(awakening);
        }
    }
    
    if (skipDisplay) {
        // Day already complete - show end screen without animation
        showDayEndScreen();
        return;
    }
    
    if (!saveData) {
        // New game - load initial card with fade in
        document.getElementById("imgDisplay").style.opacity = "0";
        document.getElementById("contentWrapper").style.opacity = "0";
        
        
        flipToBack();
        loadCardImage(currentX, currentY, false).then(() => {
            console.log("Initial card loaded");
            return waitNextFrame();
        }).then(() => {
    // Check for manifestation
    const key = `${currentX},${currentY}`;
    if (manifestationCells[key]) {
      return handleManifestation(manifestationCells[key]);
    }
  }).then(() => {
            return waitNextFrame();
        }).then(() => {
            // Fade in UI
            document.getElementById("imgDisplay").style.transition = "opacity 0.8s ease";
            document.getElementById("imgDisplay").style.opacity = "1";
            
            flipToFront();
            console.log("Calling updateDisplay from init");
            updateDisplay();

            // Day 1 opening and conditions
            setTimeout(() => {
                const embracedList = document.getElementById("embracedPhrases");
                const seed = getTodaysSeed();
                dailyConditions = generateDailyConditions(seed);

                const openingLi = document.createElement("li");
                openingLi.style.fontStyle = "italic";
                embracedList.prepend(openingLi);

                const openings = [
                    "I arrive. The territory does not acknowledge this. I begin anyway.",
                    "I am here. I do not know yet what that means for the territory, or for me.",
                    "Something begins. I am not sure I am the one beginning it."
                ];
                typeText(openingLi, pickFrom(openings) + " ", 25).then(() => {
                    if (dailyConditions.length > 0) {
                        const condLi = document.createElement("li");
                        condLi.style.fontStyle = "italic";
                        embracedList.appendChild(condLi);
                        typeText(condLi, CONDITIONS[dailyConditions[0]].opening + " ", 22);
                    }
                });
            }, 600);
        }).catch(err => {
            console.error("Error loading initial card:", err);
        });
    } else {
        // Loaded game - show current position with fade in
        document.getElementById("imgDisplay").style.opacity = "0";
        document.getElementById("contentWrapper").style.opacity = "0";
        
        
        flipToBack();
        loadCardImage(currentX, currentY, false).then(() => {
            console.log("Saved card loaded");
            return waitNextFrame();
        }).then(() => {
            // Fade in UI
            document.getElementById("imgDisplay").style.transition = "opacity 0.8s ease";
            document.getElementById("contentWrapper").style.transition = "opacity 0.8s ease";
            
            
            document.getElementById("imgDisplay").style.opacity = "1";
            document.getElementById("contentWrapper").style.opacity = "1";
            document.getElementById("controls").classList.add("visible");
            
            // Write content before flipping so it's ready when revealed
            flipToFront();
            console.log("Calling updateDisplay from saved game");
            updateDisplay();
        }).catch(err => {
            console.error("Error loading saved card:", err);
        });
    }
}

function generateAtmospheres(random, count) {
    const atmosphereTypes = Object.keys(ATMOSPHERES);
    
    for (let i = 0; i < count; i++) {
        // Pick random starting cell
        const startX = Math.floor(random() * 10);
        const startY = Math.floor(random() * 10);
        
        // Grow zone from this cell (4-8 connected cells)
        const zoneSize = Math.floor(random() * 5) + 4;
        const cells = [[startX, startY]];
        const visited = new Set([`${startX},${startY}`]);
        
        while (cells.length < zoneSize) {
            // Pick random existing cell
            const [baseX, baseY] = cells[Math.floor(random() * cells.length)];
            
            // Try to add adjacent cell
            const directions = [[-1,0], [1,0], [0,-1], [0,1]];
            const [dx, dy] = directions[Math.floor(random() * 4)];
            const newX = (baseX + dx + 10) % 10;
            const newY = (baseY + dy + 10) % 10;
            const key = `${newX},${newY}`;
            
            if (!visited.has(key)) {
                cells.push([newX, newY]);
                visited.add(key);
            }
        }
        
        const atmosphereType = atmosphereTypes[Math.floor(random() * atmosphereTypes.length)];
        atmosphereZones.push({
            id: `zone_${i}`,
            cells: cells,
            atmosphere: atmosphereType
        });
    }
}

function getAtmosphereAt(x, y) {
    for (let zone of atmosphereZones) {
        for (let [zx, zy] of zone.cells) {
            if (zx === x && zy === y) {
                return ATMOSPHERES[zone.atmosphere];
            }
        }
    }
    return null;
}

// ==============================
// Button Animations
// ==============================

function showControls() {
    const controls = document.getElementById("controls");
    controls.classList.add("visible");
}

function hideControls(onHidden) {
    const controls = document.getElementById("controls");
    controls.classList.remove("visible");
    if (onHidden) setTimeout(onHidden, 50);
}

// ==============================
// Typing Effect
// ==============================

// ==============================
// Global Text Queue
// ==============================

let _textQueueRunning = false;
const _textQueue = [];

function typeText(element, text, speed = 30) {
    return new Promise((resolve) => {
        _textQueue.push({ element, text, speed, resolve });
        if (!_textQueueRunning) _drainTextQueue();
    });
}

function _drainTextQueue() {
    if (_textQueue.length === 0) {
        _textQueueRunning = false;
        return;
    }
    _textQueueRunning = true;
    const { element, text, speed, resolve } = _textQueue.shift();
    element.textContent = '';
    let index = 0;
    const panel = document.getElementById("embracedPhrases");

    function typeChar() {
        if (index < text.length) {
            element.textContent += text.charAt(index);
            index++;
            // Scroll to bottom on every character while collapsed
            if (panel && !panel.classList.contains("expanded")) {
                panel.scrollTop = panel.scrollHeight;
            }
            setTimeout(typeChar, speed);
        } else {
            resolve();
            _drainTextQueue();
        }
    }
    typeChar();
}

// ==============================
// Floating Resource Popup (queued)
// ==============================

const _popupQueue = [];
let _popupOffset = 0; // tracks how many are currently visible

function showResourcePopup(text, color) {
    // Find anchor position near resource display
    const resourceDisplay = document.getElementById("resources");
    let baseTop = 120; // fallback
    if (resourceDisplay) {
        const rect = resourceDisplay.getBoundingClientRect();
        baseTop = rect.top + window.scrollY - 10;
    }

    const POPUP_SPACING = 22; // px between stacked popups
    const slot = _popupOffset;
    _popupOffset++;

    const popup = document.createElement("div");
    popup.textContent = text;
    popup.style.cssText = `
        position: fixed;
        left: 50%;
        top: ${baseTop - slot * POPUP_SPACING}px;
        transform: translateX(-50%) translateY(0px);
        color: ${color};
        font-family: monospace;
        font-size: 0.85rem;
        font-weight: bold;
        pointer-events: none;
        z-index: 9999;
        opacity: 1;
        transition: transform 1.2s ease-out, opacity 1.2s ease-out;
        white-space: nowrap;
    `;

    document.body.appendChild(popup);

    requestAnimationFrame(() => {
        requestAnimationFrame(() => {
            popup.style.transform = "translateX(-50%) translateY(-40px)";
            popup.style.opacity = "0";
        });
    });

    setTimeout(() => {
        popup.remove();
        _popupOffset = Math.max(0, _popupOffset - 1);
    }, 1300);
}

// ==============================
// Daily Conditions
// ==============================

const CONDITIONS = {
    fragmented: {
        opening: "Something has come apart here recently. The pieces have not been collected. I am moving through what remains.",
        traceBonus: 'void'
    },
    searching: {
        opening: "Something is present that responds to approach by receding. I cannot locate it. It is not lost.",
        disturbanceBonus: true
    },
    open: {
        opening: "The territory is permitting something today that it does not always permit. I do not know the terms of this.",
        resourceBonus: true
    },
    suspended: {
        opening: "Everything here is mid-gesture. I have arrived in the middle of something that began before I did.",
        atmosphereBonus: true
    },
    residual: {
        opening: "I know this place. I do not know how. The knowing is not comfortable.",
        hauntBonus: true
    }
};

function generateDailyConditions(seed) {
    const conditionKeys = Object.keys(CONDITIONS);
    const r = seededRandom(seed + 9999);
    const count = r() < 0.4 ? 2 : 1;
    const chosen = [];
    while (chosen.length < count) {
        const k = conditionKeys[Math.floor(r() * conditionKeys.length)];
        if (!chosen.includes(k)) chosen.push(k);
    }
    return chosen;
}

// ==============================
// Resource Threshold Prose
// ==============================

const RESOURCE_PROSE = {
    vigor: {
        high:     "There is something left. More than I expected. I do not trust it.",
        low:      "I have been spending something I cannot name, and I am running low on it. The territory has not noticed.",
        critical: "Whatever I came here with is nearly gone. I am not sure the record will hold. I am not sure I am still the one holding it."
    },
    clarity: {
        high:     "The territory is unusually legible today. The legibility makes me suspicious.",
        low:      "I am reading the space from inference now. What I see and what is there have begun to separate.",
        critical: "I am navigating from memory. The memory is not reliable. I am not sure it was ever mine."
    },
    residue: {
        high:     "I am carrying a great deal of what came before. I am not sure which parts of it are mine.",
        low:      "Something has been falling away. I notice its absence the way you notice a sound that has stopped — only after.",
        critical: "I arrive at each new space without what I was carrying. I do not know where I set it down."
    }
};

function collectResourceThresholdLines() {
    const checks = [
        { key: 'vigor', val: resources.vigor, thresholds: [
            { name: 'high',     cond: v => v >= 10 },
            { name: 'low',      cond: v => v <= 3 && v > 1 },
            { name: 'critical', cond: v => v === 1 }
        ]},
        { key: 'clarity', val: resources.clarity, thresholds: [
            { name: 'high',     cond: v => v >= 8 },
            { name: 'low',      cond: v => v <= 2 && v > 0 },
            { name: 'critical', cond: v => v === 0 }
        ]},
        { key: 'residue', val: resources.residue, thresholds: [
            { name: 'high',     cond: v => v >= 10 },
            { name: 'low',      cond: v => v <= 2 && v > 1 },
            { name: 'critical', cond: v => v === 1 }
        ]}
    ];

    const lines = [];
    checks.forEach(({ key, val, thresholds }) => {
        thresholds.forEach(({ name, cond }) => {
            const crossingKey = `${key}_${name}`;
            if (cond(val) && !resourceThresholdsCrossed[crossingKey]) {
                resourceThresholdsCrossed[crossingKey] = true;
                lines.push(RESOURCE_PROSE[key][name]);
            } else if (!cond(val)) {
                delete resourceThresholdsCrossed[crossingKey];
            }
        });
    });
    return lines;
}

// Keep old name as alias for any remaining callers
function checkResourceThresholds(embracedList) {
    // No-op — use collectResourceThresholdLines() + sequential queue instead
}

// ==============================
// Movement Prose Generation
// ==============================

const DIRECTION_PROSE = {
    up:    [
        "Something pulls northward",
        "I find myself moving north",
        "North, for reasons I have not fully examined",
        "I go north. The choice feels less like mine the longer I hold it"
    ],
    down:  [
        "Something pulls south",
        "I find myself moving south",
        "South. I have been here before, in some sense",
        "I descend, if descent is the right word for what happens on level ground"
    ],
    left:  [
        "I move toward what was behind me",
        "West. The territory offers no particular reason",
        "I find myself turning west",
        "Something draws me left, toward what I cannot see from here"
    ],
    right: [
        "I press east, into what the territory has been withholding",
        "I find myself moving east",
        "East. The direction feels borrowed",
        "Something pulls right, which is to say: away from where I have been"
    ]
};

function pickFrom(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
}

function getOpenness(x, y) {
    let open = 0;
    [[0,-1],[0,1],[-1,0],[1,0]].forEach(([dx,dy]) => {
        const nx = (x+dx+10)%10, ny = (y+dy+10)%10;
        if (!grid[ny][nx].isBlocked) open++;
    });
    return open;
}

function generateMovementProse(direction, fromX, fromY, toX, toY, toAtmosphere, fromAtmosphere) {
    const dirProse = pickFrom(DIRECTION_PROSE[direction]);
    const openness = getOpenness(toX, toY);
    const isWrapped = (direction === 'left'  && fromX === 0) ||
                      (direction === 'right' && fromX === 9) ||
                      (direction === 'up'    && fromY === 0) ||
                      (direction === 'down'  && fromY === 9);

    let parts = [];

    if (isWrapped) {
        wrappedCount++;
        parts.push(pickFrom([
            "The territory folds. I arrive somewhere that should, by any reckoning, be behind me.",
            "I reach what should be an edge and find myself in a place I have not left.",
            "The boundary I expected is not there. The territory continues through itself.",
            "I cross what I took to be the limit of this place and emerge on the other side of something I cannot name."
        ]));
    } else {
        parts.push(dirProse + ".");
    }

    if (openness <= 1 && !isWrapped) {
        parts.push(pickFrom([
            "The passage narrows. I am being directed rather than choosing.",
            "There is only one way through here. The space has already decided.",
            "The territory constricts. I continue because there is nothing else to do.",
            "I am being moved through something that has its own requirements."
        ]));
    } else if (openness === 4) {
        parts.push(pickFrom([
            "The space opens. The exposure is not comfortable.",
            "I arrive somewhere the territory has left undefended.",
            "There is more room here than I know what to do with. Something is absent that was present before.",
            "An opening. I am not sure whether this is invitation or indifference."
        ]));
    }

    if (toAtmosphere && fromAtmosphere !== toAtmosphere) {
        parts.push(toAtmosphere.mood + ".");
    } else if (toAtmosphere) {
        parts.push(`${toAtmosphere.prefix.trim()} ${toAtmosphere.suffix.trim()}`);
    } else if (fromAtmosphere && !toAtmosphere) {
        parts.push(pickFrom([
            "Whatever was in the air here has lifted. I am not sure I am relieved.",
            "The quality that had been following me through this part of the territory falls away.",
            "Something releases. The release is its own kind of loss.",
            "I step out of what I had been moving through. It does not follow. I am not sure it needed to."
        ]));
    }

    return parts.join(' ');
}

// ==============================
// Accumulation Observations
// ==============================

function maybeCollectAccumulationObservation() {
    if (directionHistory.length < 4) return null;
    if (Math.random() > 0.35) return null;

    const recent = directionHistory.slice(-6);
    const counts = { up:0, down:0, left:0, right:0 };
    recent.forEach(d => counts[d]++);
    const [dominantDir, dominantCount] = Object.entries(counts).sort((a,b)=>b[1]-a[1])[0];

    const optRecent = optionHistory.slice(-5);
    const firstCount = optRecent.filter(o => o === 1).length;
    const consistency = optRecent.length > 0 ? firstCount / optRecent.length : 0.5;

    const candidates = [];

    if (dominantCount >= 4) {
        candidates.push({
            up:    "I have been moving in one direction for longer than I have been choosing to. Something is pulling northward and I have been going with it.",
            down:  "I have been moving away from something more than toward anything. The record reflects this whether I intended it to or not.",
            left:  "The path I have taken curves. I may be circling something I have not yet been willing to approach.",
            right: "I have been moving with a consistency that does not feel entirely like mine. Something is being followed. I am not sure I am the one following it."
        }[dominantDir]);
    }

    if (optRecent.length >= 4 && consistency >= 0.8) {
        candidates.push("I have been making the same choice, in different forms, without noticing. The record has noticed.");
    } else if (optRecent.length >= 4 && consistency <= 0.2) {
        candidates.push("I have been refusing the first thing offered, consistently, for longer than feels like accident. I do not know if this is mine or something I have inherited.");
    }

    if (wrappedCount >= 2) {
        candidates.push("I have passed through the edges of this place more than once and emerged somewhere I should not be. I have stopped trying to reconcile the geography. The territory does not require my understanding of it.");
    }

    return candidates.length > 0 ? pickFrom(candidates) : null;
}

// Keep old name as no-op alias
function maybeGenerateAccumulationObservation(embracedList) {
    // No-op — use maybeCollectAccumulationObservation() + sequential queue
}

// ==============================
// Forgetting and Haunting
// ==============================

function degradePhrase(phrase, daysSince) {
    if (daysSince <= 0) return phrase;
    const rate = Math.min(0.55, daysSince * 0.14);
    const glitch = ['░', '░', '—', ' '];
    return phrase.split('').map(c =>
        c !== ' ' && Math.random() < rate
            ? glitch[Math.floor(Math.random() * glitch.length)]
            : c
    ).join('');
}

function misrememberPhrase(phrase) {
    const pool = hauntedPhrases.flatMap(p => p.split(' ').filter(w => w.length > 4));
    if (pool.length === 0) return phrase;
    const words = phrase.split(' ');
    const idx = Math.floor(Math.random() * words.length);
    words[idx] = pool[Math.floor(Math.random() * pool.length)];
    return words.join(' ');
}

function buildHauntingText(phrase) {
    const days = phraseEncounterDays[phrase] || [];
    if (days.length === 0) return null;
    const lastDay = Math.max(...days);
    const daysSince = journeyDayCount - lastDay;

    let recalled = degradePhrase(phrase, daysSince);
    if (Math.random() < 0.15) recalled = misrememberPhrase(recalled);

    return pickFrom([
        `I have written this before. Or something I cannot distinguish from this. What I wrote was: "${recalled}"`,
        `The record surfaces something from an earlier passage. I am not sure the passage was mine: "${recalled}"`,
        `Something returns. It has been altered in the returning: "${recalled}"`,
        `I wrote something here and left it. It has not stayed the same: "${recalled}"`
    ]);
}

let falsememoryFired = false;
function maybeInjectFalseMemory(embracedList) {
    if (falsememoryFired || journeyDayCount < 2 || Math.random() > (worldState.hauntBonusActive ? 0.18 : 0.08)) return;
    const allPhrases = [];
    for (let y = 0; y < 10; y++)
        for (let x = 0; x < 10; x++)
            if (grid[y][x].phrase && !hauntedPhrases.includes(grid[y][x].phrase))
                allPhrases.push(grid[y][x].phrase);
    if (allPhrases.length === 0) return;
    falsememoryFired = true;
    const phantom = allPhrases[Math.floor(Math.random() * allPhrases.length)];
    const li = document.createElement("li");
    li.style.fontStyle = "italic";
    embracedList.appendChild(li);
    typeText(li, `I recall writing: "${phantom}" — I have no record of this. The absence of record does not mean the absence of writing. `, 30);
}

// ==============================
// Item System Functions
// ==============================

function getAtmosphereTypeAt(x, y) {
    for (const zone of atmosphereZones) {
        if (zone.cells.some(([cx, cy]) => cx === x && cy === y)) {
            return zone.atmosphere;
        }
    }
    return null;
}

function hasItem(itemKey) {
    return inventory[itemKey] !== null;
}

function giveItem(itemKey) {
    if (inventory[itemKey] !== null) return false; // already held
    const item = ITEMS[itemKey];
    inventory[itemKey] = item.states[0];
    // Generational debt: an Impression someone before you already deepened
    if (itemKey === 'impression' && worldState.inheritedImpressionStage) {
        inventory[itemKey] = worldState.inheritedImpressionStage;
        worldState.inheritedImpressionStage = null;
        if (inventory[itemKey] === 'impression_2') { worldState.paletteStage = 1; applyPalette(); }
    }
    renderInventory();
    saveJourney();
    return true;
}

function consumeItem(itemKey) {
    inventory[itemKey] = null;
    renderInventory();
    saveJourney();
}

function advanceItemState(itemKey) {
    const item = ITEMS[itemKey];
    const currentState = inventory[itemKey];
    const currentIdx = item.states.indexOf(currentState);
    if (currentIdx < item.states.length - 1) {
        inventory[itemKey] = item.states[currentIdx + 1];
        renderInventory();
        saveJourney();
        return true;
    }
    return false; // already at final state
}

function renderInventory() {
    const bar = document.getElementById("inventoryBar");
    if (!bar) return;
    bar.innerHTML = "";
    Object.keys(ITEMS).forEach(itemKey => {
        const slot = document.createElement("div");
        slot.className = "inventory-slot";
        const state = inventory[itemKey];
        if (state) {
            const item = ITEMS[itemKey];
            const icon = item.stateIcons[state] || item.icon;
            slot.textContent = icon;
            slot.classList.add("held");
            slot.title = item.name;
        } else {
            slot.textContent = "·";
            slot.classList.add("empty");
        }
        bar.appendChild(slot);
    });
}

function checkItemCollection(x, y, embracedList) {
    const key = `${x},${y}`;
    const itemKey = itemCollectionCells[key];
    if (!itemKey) return;
    if (hasItem(itemKey)) return; // already held
    
    const collectionLines = {
        fragment:         "Something here has already come apart. A piece of it comes with me. I did not ask for it.",
        signal:           "There is a frequency in this place I have not encountered before. I am carrying it now, whether or not that was the intention.",
        impression:       "This place has pressed something into me that will not come out. I am not sure it was waiting for me specifically.",
        threshold_object: "I turned away from what was offered. The turning away left something behind, and I have it now.",
        residue_item:     "I have been here. Whatever that means for a place — it means something. The fact of my having been here has attached to me."
    };
    
    const collected = giveItem(itemKey);
    if (collected) {
        delete itemCollectionCells[key]; // consumed from world
        journeyDepth++;
        const li = document.createElement("li");
        li.style.fontStyle = "italic";
        embracedList.appendChild(li);
        typeText(li, collectionLines[itemKey] + " ", 22);
    }
}

function checkItemInteraction(x, y, embracedList) {
    const key = `${x},${y}`;
    const itemKey = itemInteractionCells[key];
    if (!itemKey) return;
    if (!hasItem(itemKey)) return; // don't have the required item
    
    // Trigger the interaction
    triggerItemInteraction(itemKey, key, embracedList);
}

function triggerItemInteraction(itemKey, cellKey, embracedList) {
    delete itemInteractionCells[cellKey]; // one-time trigger
    journeyDepth += 2;
    
    const item = ITEMS[itemKey];
    const currentState = inventory[itemKey];
    
    const interactionLines = {
        fragment: "What I was carrying has changed. The record has become thinner in places. I cannot find where.",
        signal: "For a moment I can see the shape of the whole thing. Then I cannot. The having-seen remains.",
        impression: "Something else is also writing. I do not know if it has always been there or if I have made it possible.",
        threshold_object: "A third thing presents itself. I had not seen it before. I am not sure it was absent.",
        residue_item: "Having been here is not a neutral fact. What I carried from here is already in the record, distributed differently than it was."
    };
    
    const li = document.createElement("li");
    li.style.fontStyle = "italic";
    embracedList.appendChild(li);
    typeText(li, interactionLines[itemKey] + " ", 22).then(() => {
        applyItemEffect(itemKey);
    });
}

function applyItemEffect(itemKey) {
    switch(itemKey) {
        case 'fragment':
            // Fragment → Shard: script words begin dropping
            advanceItemState('fragment'); // becomes shard
            worldState.fragmentWordDrop = true;
            break;
            
        case 'signal':
            // Signal: Insight — map becomes visible for rest of day
            worldState.insightActive = true;
            consumeItem('signal');
            const debugPanel = document.getElementById("debug");
            if (debugPanel) debugPanel.classList.remove("hidden");
            break;
            
        case 'impression':
            // Impression deepens through 3 states
            const advanced = advanceItemState('impression');
            const state = inventory['impression'];
            if (state === 'impression_2') {
                // Stage 1: palette shift to amber
                worldState.paletteStage = 1;
                applyPalette();
            } else if (state === 'impression_3') {
                // Stage 2: cardback changes
                worldState.cardbackStage = 1;
                // Stage 3: voice activates
                worldState.voiceActive = true;
            }
            break;
            
        case 'threshold_object':
            // Threshold Object: third choice appears for 3 moves
            consumeItem('threshold_object');
            worldState.thirdChoiceActive = true;
            worldState.thirdChoiceMovesLeft = 3;
            break;
            
        case 'residue_item':
            // Residue: slow phrase degradation, more false memories
            worldState.residueSlowDegradation = true;
            // Item stays in inventory (not consumed)
            break;
    }
    journeyDepth++;
    saveJourney();
    renderInventory();
}

function applyPalette() {
    const root = document.documentElement;
    if (worldState.paletteStage === 1) {
        // Shift nav/option accent from orange toward amber
        root.style.setProperty('--accent', '#e8a020');
    } else if (worldState.paletteStage === 2) {
        root.style.setProperty('--accent', '#c44020');
    } else {
        root.style.removeProperty('--accent');
    }
}

// The visitor takes. When it speaks, sometimes it keeps a word of yours —
// redacted from one of your own earlier lines, stored where you can't yet see it.
function visitorTakes() {
    const lines = Array.from(document.querySelectorAll("#embracedPhrases li.player-line"))
        .filter(li => !li.dataset.taken && li.textContent.trim().split(/\s+/).length >= 3);
    if (lines.length === 0) return null;
    const li = lines[Math.floor(Math.random() * lines.length)];
    const words = li.textContent.split(' ');
    const idx = words.map((w, i) => ({ w: w.replace(/[^a-z]/gi, ''), i })).filter(o => o.w.length > 3);
    if (idx.length === 0) return null;
    const pick = idx[Math.floor(Math.random() * idx.length)];
    const taken = pick.w;
    words[pick.i] = words[pick.i].replace(/[a-z]+/i, m => '░'.repeat(m.length));
    li.textContent = words.join(' ');
    li.dataset.taken = "1";
    worldState.takenFragments = worldState.takenFragments || [];
    worldState.takenFragments.push({ word: taken, phrase: li.textContent.trim(), day: journeyDayCount });
    console.log('[VISITOR] kept:', taken);
    return taken;
}

function maybeInjectVoice(embracedList) {
    if (!worldState.voiceActive) return;
    if (Math.random() > 0.5) return; // once heard, the visitor is a presence, not a rarity
    
    const voiceLines = [
        "I have been here before.",
        "The record is not the first.",
        "I am getting ready.",
        "Something is accumulating that I did not begin.",
        "I have been moving through this for longer than this passage.",
        "I have watched myself move through here.",
        "The record will outlast whoever is keeping it.",
        "I arrived before I arrived.",
        "Something in me recognises this. I do not.",
        "I am not only the one writing this.",
        "The territory has been here longer than I have been afraid of it.",
        "I have already written this. I will write it again."
    ];
    
    const voiceLi = document.createElement("li");
    voiceLi.className = "visitor-line"; // orange — the accent register; it is not external
    embracedList.appendChild(voiceLi);
    typeText(voiceLi, pickFrom(voiceLines) + " ", 30).then(() => {
        if (Math.random() < 0.3) visitorTakes();
    });
}

function applyFragmentWordDrop(text) {
    if (!worldState.fragmentWordDrop) return text;
    const words = text.split(' ');
    // Drop the first substantive word (not very short words)
    for (let i = 0; i < words.length; i++) {
        if (words[i].length > 3 && Math.random() < 0.4) {
            words[i] = '░'.repeat(words[i].length);
            break;
        }
    }
    return words.join(' ');
}

function getCardbackSrc() {
    const stage = worldState.cardbackStage || 0;
    return `spiritscripts/images/secondary/cardback${stage + 1}.png`;
}


function scrollScriptToLatest() {
    const panel = document.getElementById("embracedPhrases");
    if (panel && !panel.classList.contains("expanded")) {
        panel.scrollTop = panel.scrollHeight;
    }
}

function move(direction) {
  if (
    isHandlingNavigation ||
    isAnimating ||
    isOptionDisplayed ||
    isNavDisabled
  ) return;

  isHandlingNavigation = true;

  let newX = currentX;
  let newY = currentY;

  switch (direction) {
    case "up":    newY = (currentY - 1 + 10) % 10; break;
    case "down":  newY = (currentY + 1) % 10; break;
    case "left":  newX = (currentX - 1 + 10) % 10; break;
    case "right": newX = (currentX + 1) % 10; break;
  }

  if (grid[newY][newX].isBlocked || visitedCells[newY][newX]) {
    pulseButton(direction);
    isHandlingNavigation = false;
    return;
  }

  // Track direction for accumulation
  directionHistory.push(direction);

  // CONSUME VIGOR for movement (silent — prose handles communication)
  resources.vigor -= 1;
  totalMoveCount++;
  console.log(`[RESOURCE] Vigor: ${resources.vigor}, Clarity: ${resources.clarity}, Residue: ${resources.residue}`);

  // Check for atmosphere transitions and CONSUME RESIDUE in atmospheres
  const fromAtmosphere = getAtmosphereAt(currentX, currentY);
  const toAtmosphere = getAtmosphereAt(newX, newY);

  if (toAtmosphere) {
    resources.residue -= 1;
    console.log(`[RESOURCE] Residue consumed in atmosphere: now ${resources.residue}`);
  }

  // Check for adjacent disturbances and CONSUME CLARITY
  const disturbanceResult = checkAdjacentDisturbances(newX, newY);
  if (disturbanceResult.hasDisturbance) {
    resources.clarity -= 1;
    console.log(`[RESOURCE] Clarity consumed near disturbance: now ${resources.clarity}`);
  }

  // Generate rich movement prose
  const movementText = generateMovementProse(direction, currentX, currentY, newX, newY, toAtmosphere, fromAtmosphere);

  visitedCells[currentY][currentX] = true;
  currentX = newX;
  currentY = newY;

  navigationCount++;
  updateNavigationCounter();

  // hideControls now happens inside revealCardAt after card slides off screen

  isAnimating = true;
  updateMiniGrid();

  const embracedList = document.getElementById("embracedPhrases");
  const movementLi = document.createElement("li");
  movementLi.style.fontStyle = "italic";
  embracedList.appendChild(movementLi);

  typeText(movementLi, movementText + " ", 20).then(() => {
    // Check for resource restoration on this cell
    const entry = grid[currentY][currentX];
    const foundResources = [];
    
    if (entry.hasVigor) {
      resources.vigor += entry.hasVigor;
      console.log(`[RESOURCE] Vigor restored: +${entry.hasVigor} (now ${resources.vigor})`);
      foundResources.push('vigor');
      entry.hasVigor = null;
    }
    if (entry.hasClarity) {
      resources.clarity += entry.hasClarity;
      console.log(`[RESOURCE] Clarity restored: +${entry.hasClarity} (now ${resources.clarity})`);
      foundResources.push('clarity');
      entry.hasClarity = null;
    }
    if (entry.hasResidue) {
      resources.residue += entry.hasResidue;
      console.log(`[RESOURCE] Residue restored: +${entry.hasResidue} (now ${resources.residue})`);
      foundResources.push('residue');
      entry.hasResidue = null;
    }

    if (foundResources.length > 0) {
      updateNavigationCounter();
      updateResourceDisplay();
    }

    // Check for item collection on this cell
    checkItemCollection(currentX, currentY, embracedList);
    
    // Check for item interaction on this cell
    checkItemInteraction(currentX, currentY, embracedList);

    // Build a sequential chain of prose that might need to type in
    const resourceProse = {
      vigor: [
        "Something here restores me. I do not know what it is owed.",
        "I did not know I needed this until I was already receiving it.",
        "I leave this place with more than I arrived with. The more is not mine. I am carrying it."
      ],
      clarity: [
        "The space becomes briefly legible. I am suspicious of the legibility.",
        "Something clears. Not permanently. Not because I have earned it.",
        "I can read this place more precisely for a moment. The moment will pass."
      ],
      residue: [
        "Something here attaches to what I am carrying. I did not ask.",
        "This place leaves a trace on me that is already part of the record.",
        "What remains here comes with me. I am its way of continuing."
      ]
    };

    // Queue all prose items to type sequentially
    const proseQueue = [];

    // Resource node prose — one line per resource found
    foundResources.forEach(key => {
      proseQueue.push({ text: pickFrom(resourceProse[key]), style: { fontStyle: 'italic' } });
    });

    // Threshold prose items
    const thresholdLines = collectResourceThresholdLines();
    thresholdLines.forEach(text => {
      proseQueue.push({ text, style: { fontStyle: 'italic' } });
    });

    // Accumulation observation (maybe)
    const accObs = maybeCollectAccumulationObservation();
    if (accObs) {
      proseQueue.push({ text: accObs, style: { fontStyle: 'italic' } });
    }

    // Type queue items sequentially
    const typeNext = (i) => {
      if (i >= proseQueue.length) {
        updateNavigationCounter();
        updateResourceDisplay();
        scrollScriptToLatest();
        maybeInjectFalseMemory(embracedList);
        return Promise.resolve();
      }
      const { text, style } = proseQueue[i];
      const li = document.createElement("li");
      Object.assign(li.style, style);
      embracedList.appendChild(li);
      return typeText(li, text + " ", 22).then(() => typeNext(i + 1));
    };

    return typeNext(0);
  }).then(() => {
    // Wait for disturbance text to finish typing too
    return disturbanceResult.promise;
  }).then(() => {
    return revealCardAt(currentX, currentY, direction);
  }).then(() => {
    // Console log for testing — shows cell type on entry
    const cellKey = `${currentX},${currentY}`;
    const traceHere = appliedTraces[cellKey];
    const manifestHere = manifestationCells[cellKey];
    const atmHere = getAtmosphereAt(currentX, currentY);
    console.log(
      `[CELL ENTRY] (${currentX},${currentY})` +
      (manifestHere ? ` | ENCOUNTER: ${manifestHere}` : '') +
      (traceHere    ? ` | TRACE: ${traceHere}` : '') +
      (atmHere      ? ` | ATMOSPHERE: ${atmHere}` : '')
    );

    // Handle special encounter if present
    if (manifestHere) {
      return handleManifestation(manifestHere);
    }
  }).then(() => {
    updateDisplay();
    isAnimating = false;
    isHandlingNavigation = false;
    
    // Save after every move
    saveJourney();
    
    // Always show the card options — logAffirmation handles end-of-day after the choice
    document.getElementById("contentWrapper").style.display = "flex";
    document.getElementById("contentWrapper").style.opacity = "1";
    isOptionDisplayed = true;
    document.getElementById("options").style.display = "flex";
  }).catch(err => {
    console.error(err);
    isAnimating = false;
    isHandlingNavigation = false;
  });
}

function checkAdjacentDisturbances(x, y) {
    const directions = [[0,-1], [0,1], [-1,0], [1,0]];
    
    for (let [dx, dy] of directions) {
        const adjX = (x + dx + 10) % 10;
        const adjY = (y + dy + 10) % 10;
        
        if (grid[adjY][adjX].isBlocked && grid[adjY][adjX].disturbanceType) {
            const disturbance = DISTURBANCES[grid[adjY][adjX].disturbanceType];
            const embracedList = document.getElementById("embracedPhrases");
            const disturbanceLi = document.createElement("li");
            disturbanceLi.style.fontStyle = "italic";
            embracedList.appendChild(disturbanceLi);
            
            // Return a Promise that resolves after typing, plus a flag
            return { 
                hasDisturbance: true, 
                promise: typeText(disturbanceLi, disturbance.adjacentText + " ", 15) 
            };
        }
    }
    
    return { hasDisturbance: false, promise: Promise.resolve() };
}

function handleManifestation(manifestationType) {
    console.log(`MANIFESTATION TRIGGERED: ${manifestationType}`);
    
    return new Promise((resolve) => {
        const manifestation = MANIFESTATIONS[manifestationType];
        
        // Hide options temporarily
        document.getElementById("options").style.display = "none";
        
        // Show manifestation prompt
        const embracedList = document.getElementById("embracedPhrases");
        const manifestLi = document.createElement("li");
        manifestLi.style.fontWeight = "bold";
        manifestLi.style.marginTop = "10px";
        embracedList.appendChild(manifestLi);
        
        typeText(manifestLi, manifestation.prompt + " ", 20).then(() => {
            // Use the #options container for consistent button placement
            const optionsEl = document.getElementById("options");
            optionsEl.innerHTML = ""; // Clear existing
            optionsEl.style.display = "flex";

            manifestation.choices.forEach((choice) => {
                const btn = document.createElement("button");
                btn.textContent = choice.text;
                btn.id = "affirmationButton" + (optionsEl.children.length + 1);
                btn.className = "choice-button";
                btn.onclick = () => {
                    console.log(`Manifestation choice: ${choice.text} -> ${choice.outcome}`);
                    optionsEl.innerHTML = "";
                    optionsEl.style.display = "none";
                    applyManifestationOutcome(choice.outcome);
                    // The day closes around a resolved encounter — after this card's choice
                    pendingEncounterEnd = { type: manifestationType, phrase: grid[currentY][currentX].phrase || '' };

                    const resultLi = document.createElement("li");
                    resultLi.style.fontStyle = "italic";
                    embracedList.appendChild(resultLi);
                    typeText(resultLi, `${choice.text}. `, 20).then(() => resolve());
                };
                optionsEl.appendChild(btn);
            });
        });
    });
}

function applyManifestationOutcome(outcome) {
    const embracedList = document.getElementById("embracedPhrases");
    switch(outcome) {
        case 'revealAdjacent': {
            // Peek at phrases of all 4 adjacent unvisited, unblocked cells
            const dirs = [[0,-1,'north'],[0,1,'south'],[-1,0,'west'],[1,0,'east']];
            const peeks = [];
            dirs.forEach(([dx, dy, label]) => {
                const nx = (currentX + dx + 10) % 10;
                const ny = (currentY + dy + 10) % 10;
                if (!grid[ny][nx].isBlocked && !visitedCells[ny][nx]) {
                    const words = (grid[ny][nx].phrase || '').split(' ').slice(0, 4).join(' ');
                    peeks.push(`${label}: "${words}…"`);
                }
            });
            const peekLi = document.createElement("li");
            peekLi.style.fontStyle = "italic";
            embracedList.appendChild(peekLi);
            const peekText = peeks.length > 0
                ? `I sense what lies adjacent — ${peeks.join('; ')}. `
                : `The surrounding spaces resist my perception. `;
            typeText(peekLi, peekText, 18);
            break;
        }
        case 'addMove':
            // No move cap any more — the territory sustains you one step longer
            resources.vigor = Math.min(RESOURCE_CAPS.vigor + 2, resources.vigor + 1);
            console.log(`[RESOURCE] Encounter restores vigor: now ${resources.vigor}`);
            break;
        case 'previewRandom': {
            // Find a random unvisited, unblocked cell and reveal first few words
            const candidates = [];
            for (let y = 0; y < 10; y++) {
                for (let x = 0; x < 10; x++) {
                    if (!visitedCells[y][x] && !grid[y][x].isBlocked) {
                        candidates.push([x, y]);
                    }
                }
            }
            const echoLi = document.createElement("li");
            echoLi.style.fontStyle = "italic";
            embracedList.appendChild(echoLi);
            if (candidates.length > 0) {
                const [rx, ry] = candidates[Math.floor(Math.random() * candidates.length)];
                const fragment = (grid[ry][rx].phrase || '').split(' ').slice(0, 6).join(' ');
                typeText(echoLi, `Somewhere in the territory, I hear: "${fragment}…" `, 20);
            } else {
                typeText(echoLi, `The territory offers no more echoes. `, 20);
            }
            break;
        }
        case 'addToLog': {
            // Pull a fragment from a random visited cell's phrase as "testimony"
            const visitedPhrases = [];
            for (let y = 0; y < 10; y++) {
                for (let x = 0; x < 10; x++) {
                    if (visitedCells[y][x] && grid[y][x].phrase) {
                        visitedPhrases.push(grid[y][x].phrase);
                    }
                }
            }
            const testimonyLi = document.createElement("li");
            testimonyLi.style.fontStyle = "italic";
            embracedList.appendChild(testimonyLi);
            if (visitedPhrases.length > 0) {
                const src = visitedPhrases[Math.floor(Math.random() * visitedPhrases.length)];
                const fragment = src.split(' ').slice(0, 8).join(' ');
                typeText(testimonyLi, `A fragment surfaces from the record: "${fragment}…" `, 22);
            } else {
                typeText(testimonyLi, `The record yields nothing yet. `, 22);
            }
            break;
        }
        case 'tradeMovesForVision': {
            // The offering costs vigor — sight in exchange for endurance
            resources.vigor -= 1;
            console.log(`[RESOURCE] Offering costs vigor: now ${resources.vigor}`);
            const candidates = [];
            for (let y = 0; y < 10; y++) {
                for (let x = 0; x < 10; x++) {
                    if (!visitedCells[y][x] && !grid[y][x].isBlocked) candidates.push([x, y]);
                }
            }
            const visionLi = document.createElement("li");
            visionLi.style.fontStyle = "italic";
            embracedList.appendChild(visionLi);
            if (candidates.length > 0) {
                const [vx, vy] = candidates[Math.floor(Math.random() * candidates.length)];
                typeText(visionLi, `In exchange, I glimpse: "${grid[vy][vx].phrase}" `, 18);
            } else {
                typeText(visionLi, `The offering returns nothing. `, 18);
            }
            break;
        }
        case 'none':
        default:
            break;
    }
}

function pulseButton(id) {
    const btn = document.getElementById(id);
    btn.classList.add("pulse");
    setTimeout(() => btn.classList.remove("pulse"), 300);
}

// ==============================
// Affirmations
// ==============================

function logAffirmation(phrase, choiceIndex) {
    const embracedList = document.getElementById("embracedPhrases");
    const li = document.createElement("li");
    li.classList.add("player-line"); // the player's own words — what the visitor may take from
    embracedList.appendChild(li);

    document.getElementById("options").style.display = "none";

    // Track option choice for accumulation
    if (choiceIndex !== undefined) optionHistory.push(choiceIndex);

    // Record current card phrase for haunting
    const currentPhrase = grid?.[currentY]?.[currentX]?.phrase;
    const isHaunted = currentPhrase && hauntedPhrases.includes(currentPhrase);

    // Collect effects from this card
    const cardEffects = grid?.[currentY]?.[currentX]?.parsedEffects || [];
    cardEffects.forEach(e => { collectedEffects.push(e); });

    // Track special encounters (manifestation cells)
    const cellKey = `${currentX},${currentY}`;
    if (manifestationCells[cellKey]) specialEncountersCount++;

    typeText(li, phrase + " ", 20).then(() => {
        // Haunting echo if phrase was encountered on a prior day
        if (isHaunted && Math.random() < (worldState.hauntBonusActive ? 0.9 : 0.7)) {
            const hauntText = buildHauntingText(currentPhrase);
            if (hauntText) {
                return new Promise(resolve => {
                    setTimeout(() => {
                        const hauntLi = document.createElement("li");
                        hauntLi.style.fontStyle = "italic";
                        embracedList.appendChild(hauntLi);
                        typeText(hauntLi, hauntText + " ", 35).then(resolve);
                    }, 400);
                });
            }
        }

        // Record encounter day for future degradation
        if (currentPhrase) {
            if (!phraseEncounterDays[currentPhrase]) phraseEncounterDays[currentPhrase] = [];
            if (!phraseEncounterDays[currentPhrase].includes(journeyDayCount)) {
                phraseEncounterDays[currentPhrase].push(journeyDayCount);
            }
            if (!hauntedPhrases.includes(currentPhrase)) hauntedPhrases.push(currentPhrase);
        }
    }).then(() => {
        // Save after affirmation choice
        saveJourney();
        scrollScriptToLatest();
        
        // Second voice — the visitor, once the Impression has deepened enough
        maybeInjectVoice(embracedList);
        
        // Does the territory release the player here? Never by count — only by
        // how the day has gone. See determineDayEnd().
        const ending = determineDayEnd();
        
        if (!ending) {
            // Update nav labels and show controls BEFORE flipping
            // so letters are already on the back face when it rotates into view
            markVisitedButtons();
            showControls();
            flipToBack();

            setTimeout(() => {
                document.getElementById("contentWrapper").style.display = "none";
                document.getElementById("contentWrapper").style.opacity = "0";
                isOptionDisplayed = false;
            }, 1200);
        } else {
            endDay(ending);
        }
    });
}

// ==============================
// Day Endings — mercy in four keys
// ==============================
// A day never ends on a counter. It ends when the territory releases you:
//   encounter  — a manifestation resolved; the day closes around it
//   depletion  — something you were moving on has run out
//   enclosure  — nowhere left the territory will let you go
//   cursor     — you could move, but nothing draws you; the pull is spent
let pendingEncounterEnd = null; // set by handleManifestation when one resolves this card

function cellPull(x, y) {
    // How strongly a cell draws. The player only ever sees intensity, never source.
    if (grid[y][x].isBlocked || visitedCells[y][x]) return 0;
    const key = `${x},${y}`;
    let pull = 0;
    if (manifestationCells[key]) pull += 3;
    if (itemInteractionCells[key] && hasItem(itemInteractionCells[key])) pull += 3;
    if (itemCollectionCells[key] && !hasItem(itemCollectionCells[key])) pull += 2;
    if (grid[y][x].hasVigor || grid[y][x].hasClarity || grid[y][x].hasResidue) pull += 1;
    if (appliedTraces[key]) pull += 1;
    if (getAtmosphereAt(x, y)) pull += 1;
    if (hauntedPhrases.includes(grid[y][x].phrase)) pull += 1;
    if (worldState.liveCells && worldState.liveCells.includes(key)) pull += 1;
    return pull;
}

function adjacentCells(x, y) {
    return [
        { dir: 'up',    x, y: (y - 1 + 10) % 10 },
        { dir: 'down',  x, y: (y + 1) % 10 },
        { dir: 'left',  x: (x - 1 + 10) % 10, y },
        { dir: 'right', x: (x + 1) % 10, y },
    ];
}

function determineDayEnd() {
    if (dayEnded) return null;

    // 1. An encounter resolved on this card
    if (pendingEncounterEnd) {
        const e = pendingEncounterEnd;
        pendingEncounterEnd = null;
        return { reason: 'encounter', phrase: e.phrase, type: e.type };
    }

    // 2. Depletion — whatever you were moving on has run out
    for (const r of ['vigor', 'clarity', 'residue']) {
        if (resources[r] <= 0) return { reason: 'depletion', resource: r };
    }

    // 3. Enclosure — no enterable adjacent cells
    const adj = adjacentCells(currentX, currentY);
    const enterable = adj.filter(c => !grid[c.y][c.x].isBlocked && !visitedCells[c.y][c.x]);
    if (enterable.length === 0) return { reason: 'enclosure' };

    // 4. Cursor spent — you could go on, but nothing draws you
    if (navigationCount >= 3 && enterable.every(c => cellPull(c.x, c.y) === 0)) {
        return { reason: 'cursor' };
    }

    return null;
}

function endDay(ending) {
    dayEnded = true;
    isNavDisabled = true;
    worldState.lastDayEnd = { ...ending, day: journeyDayCount };
    journeyDepth += (ending.reason === 'cursor' ? 2 : 1);
    console.log('[DAY END]', ending);
    saveJourney();
    flipToBack();
    setTimeout(() => showDayEndScreen(ending), 1200);
}

function updateOptions() {
    const entry = grid[currentY][currentX];
    const key = `${currentX},${currentY}`;
    const trace = appliedTraces[key];

    // Recreate affirmation buttons if manifestation cleared them
    const optionsEl = document.getElementById("options");
    let b1 = document.getElementById("affirmationButton1");
    let b2 = document.getElementById("affirmationButton2");
    if (!b1 || !b2) {
        optionsEl.innerHTML = "";
        b1 = document.createElement("button");
        b1.id = "affirmationButton1";
        b2 = document.createElement("button");
        b2.id = "affirmationButton2";
        // Rebuild in the original order with the "or" divider between
        optionsEl.appendChild(b1);
        const orDiv = document.createElement("div");
        orDiv.id = "affirmationTitle";
        orDiv.textContent = "or";
        optionsEl.appendChild(orDiv);
        optionsEl.appendChild(b2);
    }

    // Check for loop trace
    if (trace === 'loop' && previousChoices) {
        b1.textContent = previousChoices[0];
        b2.textContent = previousChoices[1];
        
        b1.onclick = () => logAffirmation(previousChoices[2], 1);
        b2.onclick = () => logAffirmation(previousChoices[3], 2);
    }
    // Check for void trace
    else if (trace === 'void') {
        const hideFirst = Math.random() > 0.5;
        
        if (hideFirst) {
            b1.textContent = "[ REDACTED ]";
            b2.textContent = entry.affirmationChoiceB || "";
            
            b1.onclick = () => logAffirmation("The choice was made for you. ", 1);
            b2.onclick = () => logAffirmation(entry.affirmationPhraseB || "", 2);

        } else {
            b1.textContent = entry.affirmationChoiceA || "";
            b2.textContent = "[ REDACTED ]";
            
            b1.onclick = () => logAffirmation(entry.affirmationPhraseA || "", 1);
            b2.onclick = () => logAffirmation("The choice was made for you. ", 2);
        }
    }
    // Normal choices
    else {
        b1.textContent = entry.affirmationChoiceA || "";
        b2.textContent = entry.affirmationChoiceB || "";

        b1.onclick = () => logAffirmation(entry.affirmationPhraseA || "", 1);
        b2.onclick = () => logAffirmation(entry.affirmationPhraseB || "", 2);
        
        // Third choice — appears when Threshold Object has been used
        const existingB3 = document.getElementById("affirmationButton3");
        if (existingB3) existingB3.remove();
        
        if (worldState.thirdChoiceActive && worldState.thirdChoiceMovesLeft > 0) {
            const b3 = document.createElement("button");
            b3.id = "affirmationButton3";
            b3.className = "choice-button third";
            b3.textContent = entry.affirmationPhraseA ? "and yet" : "or perhaps";
            b3.onclick = () => {
                // Third choice — use phrase B reversed/combined as the strange option
                const thirdPhrase = entry.affirmationPhraseB
                    ? entry.affirmationPhraseB.split(' ').reverse().join(' ')
                    : entry.affirmationPhraseA || "";
                worldState.thirdChoiceMovesLeft--;
                if (worldState.thirdChoiceMovesLeft <= 0) worldState.thirdChoiceActive = false;
                logAffirmation(thirdPhrase, 3);
            };
            document.getElementById("options").appendChild(b3);
        }
        
        // Store for potential loop
        previousChoices = [
            entry.affirmationChoiceA,
            entry.affirmationChoiceB,
            entry.affirmationPhraseA,
            entry.affirmationPhraseB
        ];
    }
}

// ==============================
// Navigation Display
// ==============================

function updateDisplay() {
    const entry = grid?.[currentY]?.[currentX];
    
    console.log("updateDisplay called - position:", currentX, currentY, "entry:", entry);
    
    if (!entry) {
        console.error("No entry found at position", currentX, currentY);
        return;
    }

    // Apply Clarity distortion — low Clarity corrupts the displayed phrase
    let displayPhrase = entry.phrase || "";
    if (resources.clarity <= 2 && displayPhrase) {
        const corruptionRate = resources.clarity <= 0 ? 0.5 : (3 - resources.clarity) * 0.12;
        const glitchChars = ['░', '▒', '▓', '·', '—', ' '];
        displayPhrase = displayPhrase.split('').map(c =>
            c !== ' ' && Math.random() < corruptionRate
                ? glitchChars[Math.floor(Math.random() * glitchChars.length)]
                : c
        ).join('');
    }
    
    document.getElementById("value2").innerText = displayPhrase;
    
    // Apply fragment word drop effect to card phrase if active
    const shownPhrase = applyFragmentWordDrop(displayPhrase);
    
    // Write to card face overlay — clear first so it feels revealed fresh
    const cardPhraseSpan = document.querySelector("#cardPhrase span");
    if (cardPhraseSpan) {
        cardPhraseSpan.style.transition = "none";
        cardPhraseSpan.style.opacity = "0";
        cardPhraseSpan.textContent = shownPhrase;
        // Show immediately — backface-visibility handles natural reveal during flip
        requestAnimationFrame(() => {
            cardPhraseSpan.style.opacity = "1";
        });
    }
    updateOptions();
    updateEffectTags(entry.parsedEffects);
    applyCardEffects(entry.parsedEffects);
    
    // Check for trace and apply effects
    const key = `${currentX},${currentY}`;
    const trace = appliedTraces[key];
    
    if (trace) {
        const traceInfo = TRACES[trace];
        const embracedList = document.getElementById("embracedPhrases");
        const traceLi = document.createElement("li");
        traceLi.style.fontStyle = "italic";
        embracedList.appendChild(traceLi);
        typeText(traceLi, traceInfo.text + " ", 20);
        
        // Apply trace effects
        switch(traceInfo.effect) {
            case 'doubleReveal':
                // afterimage: both choices shown, but selecting one replays the phrase slowly beneath
                setTimeout(() => {
                    const b1 = document.getElementById("affirmationButton1");
                    const b2 = document.getElementById("affirmationButton2");
                    const origB1 = b1.onclick;
                    const origB2 = b2.onclick;
                    const wrapWithEcho = (btn, origHandler, phrase) => {
                        btn.onclick = () => {
                            origHandler();
                            setTimeout(() => {
                                const echoLi = document.createElement("li");
                                echoLi.style.fontStyle = "italic";
                                embracedList.appendChild(echoLi);
                                typeText(echoLi, phrase + " ", 45);
                            }, 600);
                        };
                    };
                    wrapWithEcho(b1, origB1, entry.phrase || "");
                    wrapWithEcho(b2, origB2, entry.phrase || "");
                }, 150);
                break;
                
            case 'garbledPreview':
                // static: garble one choice button text; hovering restores it
                setTimeout(() => {
                    const b1 = document.getElementById("affirmationButton1");
                    const b2 = document.getElementById("affirmationButton2");
                    const target = Math.random() > 0.5 ? b1 : b2;
                    const original = target.textContent;
                    target.textContent = original.split('').map(c =>
                        Math.random() > 0.45 ? c : '≋'
                    ).join('');
                    target.addEventListener('mouseenter', () => { target.textContent = original; }, { once: true });
                }, 150);
                break;
                
            case 'jumpSpace':
                // skip: time stutters in your favour — the territory sustains you one step longer
                resources.vigor = Math.min(RESOURCE_CAPS.vigor + 2, resources.vigor + 1);
                console.log(`[RESOURCE] Skip trace restores vigor: now ${resources.vigor}`);
                updateNavigationCounter();
                break;
                
            case 'repeatChoices':
                // loop: already handled in updateOptions — choices mirror the previous card
                break;
                
            case 'blankChoice':
                // void: already handled in updateOptions — one choice is redacted
                break;
        }
    }
}

function applyCardEffects(effects) {
    // Effects are passive card attributes — no mechanical effect yet.
    // They accumulate in the end-screen documentation.
}

let _pendingEcho = null; // For 'impression' effect

function updateEffectTags(effects) {
    const container = document.querySelector('.card-front #effectTags');
    
    if (!container) {
        return;
    }
    
    container.innerHTML = '';
    
    if (!effects || effects.length === 0) {
        return;
    }
    
    effects.forEach(effectKey => {
        const effect = EFFECTS[effectKey];
        if (!effect) {
            return;
        }
        
        const tag = document.createElement("div");
        tag.className = "effect-tag";
        tag.textContent = effect.icon;
        tag.title = effect.label;
        container.appendChild(tag);
    });
}

function updateNavigationCounter() {
    const counterEl = document.getElementById("navigation-counter");
    if (!counterEl) return;
    
    counterEl.innerHTML = `
        <div style="line-height: 1.6;">
            <div><strong>Day ${journeyDayCount}</strong></div>
            <div>Moves today: ${navigationCount}${dayEnded ? ' (day ended)' : ''}</div>
            <div style="margin-top: 8px; font-size: 0.85em;">
                <div>Vigor: ${resources.vigor}</div>
                <div>Clarity: ${resources.clarity}</div>
                <div>Residue: ${resources.residue}</div>
            </div>
        </div>
    `;
}

function updateResourceDisplay() {
    const resourceDisplay = document.getElementById("resources");
    if (resourceDisplay) {
        resourceDisplay.innerHTML = `
            <div>Vigor: ${resources.vigor}</div>
            <div>Clarity: ${resources.clarity}</div>
            <div>Residue: ${resources.residue}</div>
        `;
    }
}

function updateNavigationCircles() {
    ["up", "down", "left", "right"].forEach(dir => {
        const btn = document.getElementById(dir);
        btn.textContent = getFirstWordInDirection(dir);
    });
}

function getFirstWordInDirection(direction) {
    const [dx, dy] = getDirectionOffset(direction);
    const x = (currentX + dx + 10) % 10;
    const y = (currentY + dy + 10) % 10;
    
    if (grid[y][x].isBlocked) {
        const disturbanceType = grid[y][x].disturbanceType;
        if (disturbanceType) {
            return DISTURBANCES[disturbanceType].icon;
        }
        return "▪";
    }
    
    // Check for garbled preview trace
    const key = `${x},${y}`;
    const trace = appliedTraces[key];
    
    if (trace === 'static') {
        return "≋≋≋";
    }
    
    return grid[y][x].phrase.split(" ")[0];
}

// ==============================
// Card
// ==============================

// Élan — a live card breathes. The overlay sits beside the card (outside the 3D
// context, which has burned us before) and is shown only while the front is up.
function showElanIfLive() {
  const layer = document.getElementById("elanLayer");
  if (!layer) return;
  const key = `${currentX},${currentY}`;
  const isLive = Array.isArray(worldState.liveCells) && worldState.liveCells.includes(key);
  layer.classList.toggle("live", isLive);
}
function hideElan() {
  const layer = document.getElementById("elanLayer");
  if (layer) layer.classList.remove("live");
}

function flipToBack() {
  hideElan();
  card.classList.remove("face-up", "flipping");
  card.classList.add("face-down", "flipping");
  setTimeout(() => {
    card.classList.remove("flipping");
  }, 1250);
}

function flipToFront() {
  card.classList.remove("face-down", "flipping");
  card.classList.add("face-up", "flipping");
  setTimeout(() => {
    card.classList.remove("flipping");
    showElanIfLive();
  }, 1250);
}

function getSlideOffset(direction) {
  const distance = 800;
  switch (direction) {
    case "up":    return { x: 0, y: distance };
    case "down":  return { x: 0, y: -distance };
    case "left":  return { x: distance, y: 0 };
    case "right": return { x: -distance, y: 0 };
    default:      return { x: 0, y: 0 };
  }
}

function loadCardImage(x, y, useBack = false) {
  return new Promise((resolve, reject) => {
    const targetElement = useBack 
      ? document.getElementById("activeBackImage")
      : activeImage;
      
    if (!targetElement) return reject("No target image element");

    const entry = grid[y][x];
    if (!entry) return reject("No data entry");

    const src = useBack ? getCardbackSrc() : entry.cardfront;
    if (!src) return reject("No image source");

    const img = new Image();
    img.onload = () => {
      targetElement.src = img.src;
      
      // Fade image based on how many days ago this phrase was first encountered
      if (!useBack && entry.phrase) {
          const days = phraseEncounterDays[entry.phrase] || [];
          if (days.length > 0) {
              const firstDay = Math.min(...days);
              const daysSince = journeyDayCount - firstDay;
              const opacity = Math.max(0.25, 1 - (daysSince * 0.2));
              targetElement.style.opacity = opacity.toFixed(2);
          } else {
              targetElement.style.opacity = "1";
          }
      }
      
      resolve();
    };
    img.onerror = () => reject("Failed to load image: " + src);

    img.src = src;
  });
}

function waitNextFrame() {
  return new Promise(resolve => requestAnimationFrame(() => resolve()));
}

async function revealCardAt(x, y, direction) {
  if (!grid?.[y]?.[x]) return;

  if (!direction) {
    await loadCardImage(x, y, false);
    await waitNextFrame();
    await waitNextFrame();
    await waitNextFrame();
    flipToFront();
    return;
  }

  // Ensure imgDisplay is visible
  imgDisplay.style.opacity = "1";

  const offset = getSlideOffset(direction);
  imgDisplay.style.transition = "transform 0.6s ease-in, opacity 0.6s ease-in";
  imgDisplay.style.transform = `translate(${offset.x}px, ${offset.y}px)`;
  imgDisplay.style.opacity = "0";

  await new Promise(resolve => setTimeout(resolve, 600));

  // Card is now off screen — hide controls before new card enters
  hideControls();

  await loadCardImage(x, y, true);
  await waitNextFrame();
  await waitNextFrame();
  await waitNextFrame();

  imgDisplay.style.transition = "none";
  imgDisplay.style.transform = `translate(${-offset.x}px, ${-offset.y}px)`;
  imgDisplay.style.opacity = "0";

  await waitNextFrame();

  imgDisplay.style.transition = "transform 0.6s ease-out, opacity 0.6s ease-out";
  imgDisplay.style.transform = "translate(0px, 0px)";
  imgDisplay.style.opacity = "1";

  await new Promise(resolve => setTimeout(resolve, 600));

  imgDisplay.style.transform = "";
  imgDisplay.style.transition = "";
  // Don't reset opacity here - keep it at 1

  await loadCardImage(x, y, false);
  await waitNextFrame();
  await waitNextFrame();
  await waitNextFrame();
  
  flipToFront();
}

// ==============================
// Mini Grid
// ==============================

function initializeMiniGrid() {
    const miniGrid = document.getElementById("miniGrid");
    miniGrid.innerHTML = "";

    for (let i = 0; i < 100; i++) {
        const cell = document.createElement("div");
        cell.className = "cell";
        miniGrid.appendChild(cell);
    }

    const indicator = document.createElement("div");
    indicator.id = "currentIndicator";
    miniGrid.appendChild(indicator);

    updateMiniGrid();
}

function updateMiniGrid() {
    const miniGrid = document.getElementById("miniGrid");
    const indicator = document.getElementById("currentIndicator");

    if (!miniGrid || !indicator) return;

    miniGrid.childNodes.forEach((cell, index) => {
        if (!cell || cell.id === 'currentIndicator') return; // Skip the indicator element
        
        cell.classList.remove("visited-cell", "blocked-cell", "trace-cell", "manifestation-cell", 
                              "atmosphere-liminal", "atmosphere-residual", "atmosphere-potential", "atmosphere-archive");
        cell.textContent = '';
        
        if (grid && grid.length > 0) {
            const y = Math.floor(index / 10);
            const x = index % 10;
            
            // Safety check
            if (!grid[y] || !grid[y][x]) return;
            
            const key = `${x},${y}`;
            
            // Add atmosphere background
            const atmosphere = getAtmosphereAt(x, y);
            if (atmosphere) {
                const atmosphereKey = Object.keys(ATMOSPHERES).find(
                    k => ATMOSPHERES[k] === atmosphere
                );
                if (atmosphereKey) {
                    cell.classList.add(`atmosphere-${atmosphereKey}`);
                }
            }
            
            if (grid[y][x].isBlocked) {
                cell.classList.add("blocked-cell");
            }
            
            if (appliedTraces[key]) {
                cell.classList.add("trace-cell");
            }
            
            if (manifestationCells[key]) {
                cell.classList.add("manifestation-cell");
            }
            
            // Add markers for special cells (only if not visited)
            if (visitedCells[y] && !visitedCells[y][x]) {
                const setMarker = (text, color) => {
                    cell.textContent = text;
                    cell.style.fontSize = '10px';
                    cell.style.fontWeight = 'bold';
                    cell.style.display = 'flex';
                    cell.style.alignItems = 'center';
                    cell.style.justifyContent = 'center';
                    cell.style.color = color;
                };
                
                if (itemInteractionCells[key] && hasItem(itemInteractionCells[key])) {
                    setMarker('✦', '#ffcc00'); // active interaction — gold
                } else if (itemCollectionCells[key]) {
                    const alreadyHeld = hasItem(itemCollectionCells[key]);
                    setMarker('◆', alreadyHeld ? '#444' : '#51e516'); // item cell — green if collectable, grey if held
                } else if (itemInteractionCells[key]) {
                    setMarker('▸', '#666'); // interaction cell but item not held — grey
                } else if (appliedTraces[key] || manifestationCells[key]) {
                    setMarker('?', '#fff');
                } else if (grid[y][x].hasVigor) {
                    setMarker('◉', '#0ad86d');
                } else if (grid[y][x].hasClarity) {
                    setMarker('◐', '#3b82f6');
                } else if (grid[y][x].hasResidue) {
                    setMarker('◌', '#8b5cf6');
                }
            }
        }
    });

    if (visitedCells && visitedCells.length > 0) {
        visitedCells.forEach((row, y) => {
            if (row) {
                row.forEach((visited, x) => {
                    const cellIndex = y * 10 + x;
                    if (visited && miniGrid.childNodes[cellIndex]) {
                        miniGrid.childNodes[cellIndex].classList.add("visited-cell");
                    }
                });
            }
        });
    }

    if (typeof currentX !== 'undefined' && typeof currentY !== 'undefined' && indicator) {
        indicator.style.transform = `translate(${currentX * 20}px, ${currentY * 20}px)`;
    }
}

// ==============================
// Day End Screen
// ==============================

// ==============================
// Day End — the language of how you were released
// ==============================

const DAY_END_PROSE = {
    depletion: {
        vigor:   ["Whatever I was moving on has run out. The territory does not stop; it stops holding me. I am set down.", "I have spent what I did not know I was carrying. What remains is not enough to go on with. This is not a decision."],
        clarity: ["I can no longer read what is in front of me. The shapes have gone to noise. I am released from a place I have stopped being able to see.", "The territory has become illegible, or I have. It amounts to the same. I am let go from it."],
        residue: ["I arrive at each space with nothing carried from the last. There is no through-line to keep. The territory lets me go, or I let go of it.", "What I was carrying forward has fallen away entirely. I am clean in a way that feels like being emptied out. I am put down here."],
        _screen: "Something ran out."
    },
    enclosure: {
        _lines: ["Every direction has closed. The territory has nowhere left it will let me go. I am held here, which is its own kind of being released.", "The walls have arrived at me. There is no way on, and the record does not require one. I stop where I am stopped."],
        _screen: "The territory closed around me."
    },
    encounter: {
        _lines: ["Something has met me here, and the day closes around it. Whatever else the territory had, it withholds now. This was the thing.", "The encounter is the day. What came before was approach. What comes after is rest."],
        _screen: "Something met me here."
    },
    cursor: {
        _lines: ["Nothing draws me on. The pull that brought me this far has spent itself. I could continue. There is no reason to. The territory lets me rest.", "I have followed something as far as it goes. It does not go further. I am released, not stopped."],
        _screen: "The pull is spent."
    }
};

function dayEndLine(ending) {
    const set = DAY_END_PROSE[ending.reason] || DAY_END_PROSE.cursor;
    if (ending.reason === 'depletion') return pickFrom(set[ending.resource] || set.vigor);
    return pickFrom(set._lines);
}

function showDayEndScreen(ending) {
    ending = ending || worldState.lastDayEnd || { reason: 'cursor' };
    document.getElementById("controls").classList.remove("visible");
    document.getElementById("options").style.display = "none";
    document.getElementById("contentWrapper").style.display = "none";
    document.getElementById("imgDisplay").style.display = "none";
    hideElan();
    
    // Write the release into the script — the language depends on how the day ended
    const embracedList = document.getElementById("embracedPhrases");
    const dayEndLi = document.createElement("li");
    dayEndLi.style.fontStyle = "italic";
    embracedList.appendChild(dayEndLi);
    typeText(dayEndLi, dayEndLine(ending) + " ", 22).then(() => {
        const restLi = document.createElement("li");
        restLi.style.fontStyle = "italic";
        embracedList.appendChild(restLi);
        typeText(restLi, "I must rest. ", 22);
        scrollScriptToLatest();
    });

    const existing = document.getElementById("dayEndOverlay");
    if (existing) existing.remove();
    
    const overlay = document.createElement("div");
    overlay.id = "dayEndOverlay";
    
    const effectTally = {};
    collectedEffects.forEach(e => { effectTally[e] = (effectTally[e] || 0) + 1; });
    const effectLines = Object.keys(EFFECTS)
        .filter(k => effectTally[k])
        .map(k => `<div>${EFFECTS[k].icon} ${EFFECTS[k].label} ×${effectTally[k]}</div>`)
        .join('') || '<div>—</div>';

    const screenLine = (DAY_END_PROSE[ending.reason] || DAY_END_PROSE.cursor)._screen;

    overlay.innerHTML = `
        <div class="day-end-inner">
            <p>${screenLine}</p>
            <p>Come back tomorrow.</p>
            <div class="day-end-stats">
                <div>Day ${journeyDayCount}</div>
                <div>Spaces moved: ${totalMoveCount}</div>
                <div>Encounters: ${specialEncountersCount}</div>
                <div class="day-end-effects-label">Effects:</div>
                ${effectLines}
            </div>
        </div>
    `;
    document.body.appendChild(overlay);
    
    dayEnded = true;
    saveJourney();
}

function markVisitedButtons() {
    ["up", "down", "left", "right"].forEach(dir => {
        const [dx, dy] = getDirectionOffset(dir);
        const x = (currentX + dx + 10) % 10;
        const y = (currentY + dy + 10) % 10;
        const btn = document.getElementById(dir);

        btn.classList.toggle("visited", visitedCells[y][x]);
        btn.classList.toggle("blocked", grid[y][x].isBlocked === true);

        // The cursor: not what is there, only how strongly it draws
        const pull = cellPull(x, y);

        // Label is the first letter of the card phrase, skipping articles
        const cardinalFallback = { up: 'N', down: 'S', left: 'W', right: 'E' };
        let label = cardinalFallback[dir];
        if (grid[y][x] && grid[y][x].phrase && !grid[y][x].isBlocked) {
            const words = grid[y][x].phrase.trim().toLowerCase().split(/\s+/);
            const articles = new Set(['the','a','an']);
            const firstWord = words.find(w => !articles.has(w)) || words[0];
            if (firstWord) label = firstWord[0].toUpperCase();
        }

        const spokeSVG = `<svg class="emanata" viewBox="-60 -60 120 120" xmlns="http://www.w3.org/2000/svg">${Array.from({length:12},(_,i)=>`<line x1="0" y1="-32" x2="0" y2="-48" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" transform="rotate(${i*30})"/>`).join('')}</svg>`;

        if (pull > 0) {
            const intensity = Math.min(pull, 5) / 5;               // 0.2 … 1
            const op = (0.25 + 0.75 * intensity).toFixed(2);
            const sz = (0.22 + 0.16 * intensity).toFixed(2);
            btn.innerHTML = `${spokeSVG}<span>${label}</span><span class="pull-mark" style="opacity:${op};font-size:${sz}em;">●</span>`;
        } else {
            btn.innerHTML = `${spokeSVG}<span>${label}</span>`;
        }
    });
}

function getDirectionOffset(direction) {
    switch (direction) {
        case "up": return [0, -1];
        case "down": return [0, 1];
        case "left": return [-1, 0];
        case "right": return [1, 0];
        default: return [0, 0];
    }
}

function debugToggle(btn) {
    const wrap = document.getElementById("debug");
    wrap.classList.toggle("hidden");
    btn.innerHTML = wrap.classList.contains("hidden")
        ? "Open documentation"
        : "Close documentation";
}

// ==============================
// Initialization
// ==============================

document.addEventListener("DOMContentLoaded", () => {
    document.getElementById("controls").classList.remove("visible");
    // Map always hidden from player — it exists in DOM for internal logic only
    const debugPanel = document.getElementById("debug");
    if (debugPanel) {
        debugPanel.classList.add("hidden");
    }
    // Hide the toggle button
    const toggleBtn = document.getElementById("toggle");
    if (toggleBtn) {
        toggleBtn.style.display = "none";
    }
    loadData().then(() => {
        renderInventory();
        applyPalette();
        // Update cardback to reflect current worldState
        const backImg = document.querySelector(".card-back img");
        if (backImg) backImg.src = getCardbackSrc();
    });

    // Hide the old #value2 box — card phrase now lives on the card itself
    const value2 = document.getElementById("value2");
    if (value2) value2.style.display = "none";
    document.addEventListener("keydown", (e) => {
        // Secret debug map toggle: Ctrl+M
        if (e.ctrlKey && !e.shiftKey && e.key === "m") {
            const debugPanel = document.getElementById("debug");
            if (debugPanel) debugPanel.classList.toggle("hidden");
            return;
        }
        // Secret debug: Ctrl+A restores +3 vigor (extends the day)
        if (e.ctrlKey && !e.shiftKey && e.key === "a") {
            e.preventDefault();
            resources.vigor += 3;
            updateNavigationCounter();
            console.log("[DEBUG] +3 vigor. Resources:", resources);
            return;
        }
        // Secret debug: Ctrl+Shift+X wipes the save and reloads (the only way to restart)
        if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === "x") {
            e.preventDefault();
            localStorage.removeItem("spiritScriptsJourney");
            location.reload();
            return;
        }
        // Navigation arrows
        if (!isOptionDisplayed && !isNavDisabled && !isAnimating && !isHandlingNavigation) {
            if (e.key === "ArrowUp")    { e.preventDefault(); move("up"); return; }
            if (e.key === "ArrowDown")  { e.preventDefault(); move("down"); return; }
            if (e.key === "ArrowLeft")  { e.preventDefault(); move("left"); return; }
            if (e.key === "ArrowRight") { e.preventDefault(); move("right"); return; }
        }
        // Choice keys — 1 and 2 (works for both card choices and encounter choices)
        const optionsVisible = document.getElementById("options")?.style.display !== "none" &&
                               document.getElementById("affirmationButton1");
        if (isOptionDisplayed || optionsVisible) {
            if (e.key === "1") document.getElementById("affirmationButton1")?.click();
            if (e.key === "2") document.getElementById("affirmationButton2")?.click();
        }
    });
    const scriptPanel = document.getElementById("embracedPhrases");
    scriptPanel.addEventListener("click", () => {
        scriptPanel.classList.toggle("expanded");
        if (!scriptPanel.classList.contains("expanded")) {
            // Scroll to bottom so newest text shows
            setTimeout(() => {
                scriptPanel.scrollTop = scriptPanel.scrollHeight;
            }, 420);
        }
    });
});

document.getElementById("up").addEventListener("click", () => move("up"));
document.getElementById("down").addEventListener("click", () => move("down"));
document.getElementById("left").addEventListener("click", () => move("left"));
document.getElementById("right").addEventListener("click", () => move("right"));

document.getElementById("toggle").addEventListener("click", function () {
    debugToggle(this);
});