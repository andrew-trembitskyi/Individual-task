document.addEventListener('DOMContentLoaded', () => {
    const workspace = document.getElementById('workspace');
    const world = document.getElementById('canvas-world');
    const elementsLayer = document.getElementById('elements-layer');
    const connectionsLayer = document.getElementById('connections-layer');
    const drawingsLayer = document.getElementById('drawings-layer');
    const saveStatus = document.getElementById('save-status');
    const zoomLabel = document.getElementById('zoom-label');
    const imageInput = document.getElementById('image-upload-input');

    // Стан дошки
    let state = {
        elements: INITIAL_BOARD_DATA.elements || [],
        connections: INITIAL_BOARD_DATA.connections || [],
        strokes: INITIAL_BOARD_DATA.strokes || []
    };

    let historyStack = [];
    let currentTool = 'select';
    let selectedColor = '#6b1426';
    let selectedElementId = null;
    let connectSourceId = null;

    // Камера
    let panX = -1850;
    let panY = -1900;
    let zoom = 1;
    let isPanning = false;
    let spacePressed = false;
    let panStart = { x: 0, y: 0 };

    // Перетягування / Ресайз / Малювання / Стирання
    let dragItem = null;
    let dragOffset = { x: 0, y: 0 };
    let resizeItem = null;
    let resizeStart = { x: 0, y: 0, w: 0, h: 0 };
    let isDrawing = false;
    let currentStroke = null;
    let isErasing = false;
    let erasedInCurrentDrag = false;
    let saveTimer = null;

    function pushHistory() {
        historyStack.push(JSON.stringify(state));
        if (historyStack.length > 30) historyStack.shift();
    }

    function updateTransform() {
        world.style.transform = `translate(${panX}px, ${panY}px) scale(${zoom})`;
        zoomLabel.textContent = `${Math.round(zoom * 100)}%`;
    }

    function screenToWorld(clientX, clientY) {
        const rect = workspace.getBoundingClientRect();
        return {
            x: (clientX - rect.left - panX) / zoom,
            y: (clientY - rect.top - panY) / zoom
        };
    }

    function scheduleSave() {
        saveStatus.innerHTML = '<i class="bi bi-arrow-repeat text-warning"></i> Збереження...';
        clearTimeout(saveTimer);
        saveTimer = setTimeout(() => {
            fetch(SYNC_URL, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-CSRFToken': CSRF_TOKEN
                },
                body: JSON.stringify(state)
            })
            .then(r => r.json())
            .then(data => {
                if (data.status === 'ok') {
                    saveStatus.innerHTML = '<i class="bi bi-cloud-check text-success"></i> Збережено';
                }
            })
            .catch(() => {
                saveStatus.innerHTML = '<i class="bi bi-exclamation-triangle text-danger"></i> Помилка';
            });
        }, 500);
    }

    // Математична перевірка відстані від точки до відрізка (для точної роботи гумки)
    function distToSegment(px, py, x1, y1, x2, y2) {
        const l2 = (x2 - x1) ** 2 + (y2 - y1) ** 2;
        if (l2 === 0) return Math.hypot(px - x1, py - y1);
        let t = ((px - x1) * (x2 - x1) + (py - y1) * (y2 - y1)) / l2;
        t = Math.max(0, Math.min(1, t));
        return Math.hypot(px - (x1 + t * (x2 - x1)), py - (y1 + t * (y2 - y1)));
    }

    function isStrokeHit(stroke, wx, wy, radius) {
        const pts = stroke.points || [];
        if (pts.length === 0) return false;
        if (pts.length === 1) {
            return Math.hypot(wx - pts[0][0], wy - pts[0][1]) <= radius;
        }
        for (let i = 0; i < pts.length - 1; i++) {
            if (distToSegment(wx, wy, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]) <= radius) {
                return true;
            }
        }
        return false;
    }

    function eraseAtPoint(wx, wy) {
        const radius = 15 / zoom;
        const remaining = state.strokes.filter(stroke => !isStrokeHit(stroke, wx, wy, radius));
        if (remaining.length !== state.strokes.length) {
            if (!erasedInCurrentDrag) {
                pushHistory();
                erasedInCurrentDrag = true;
            }
            state.strokes = remaining;
            renderStrokes();
        }
    }

    // Завантаження зображення на сервер і додавання на полотно
    function uploadAndPlaceImage(file) {
        if (!file || !file.type.startsWith('image/')) return;

        saveStatus.innerHTML = '<i class="bi bi-cloud-arrow-up text-info"></i> Завантаження фото...';
        const formData = new FormData();
        formData.append('image', file);

        fetch(UPLOAD_IMAGE_URL, {
            method: 'POST',
            headers: {
                'X-CSRFToken': CSRF_TOKEN
            },
            body: formData
        })
        .then(r => r.json())
        .then(data => {
            if (data.status === 'ok' && data.url) {
                const tempImg = new Image();
                tempImg.onload = () => {
                    const maxSide = 360;
                    let w = tempImg.naturalWidth || 260;
                    let h = tempImg.naturalHeight || 200;
                    if (w > maxSide || h > maxSide) {
                        const ratio = Math.min(maxSide / w, maxSide / h);
                        w = Math.round(w * ratio);
                        h = Math.round(h * ratio);
                    }

                    const rect = workspace.getBoundingClientRect();
                    const centerWorld = screenToWorld(rect.left + rect.width / 2, rect.top + rect.height / 2);

                    pushHistory();
                    const newEl = {
                        id: 'el_' + Date.now(),
                        type: 'image',
                        x: Math.round(centerWorld.x - w / 2),
                        y: Math.round(centerWorld.y - h / 2),
                        w: w,
                        h: h,
                        color: '#1e1e22',
                        imageUrl: data.url
                    };
                    state.elements.push(newEl);
                    selectedElementId = newEl.id;
                    setTool('select');
                    renderAll();
                    scheduleSave();
                };
                tempImg.src = data.url;
            } else {
                saveStatus.innerHTML = '<i class="bi bi-exclamation-triangle text-danger"></i> Помилка фото';
            }
        })
        .catch(() => {
            saveStatus.innerHTML = '<i class="bi bi-exclamation-triangle text-danger"></i> Помилка мережі';
        });
    }

    // Рендеринг стрілок-зв'язків
    function renderConnections() {
        const defs = connectionsLayer.querySelector('defs').outerHTML;
        let linesHtml = '';
        state.connections.forEach(conn => {
            const fromEl = state.elements.find(e => e.id === conn.from);
            const toEl = state.elements.find(e => e.id === conn.to);
            if (fromEl && toEl) {
                const x1 = fromEl.x + fromEl.w / 2;
                const y1 = fromEl.y + fromEl.h / 2;
                const x2 = toEl.x + toEl.w / 2;
                const y2 = toEl.y + toEl.h / 2;
                linesHtml += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#b82544" stroke-width="2.5" marker-end="url(#cherry-arrow)" />`;
            }
        });
        connectionsLayer.innerHTML = defs + linesHtml;
    }

    // Рендеринг ліній маркера
    function renderStrokes() {
        drawingsLayer.innerHTML = state.strokes.map(s => {
            const pts = s.points.map(p => `${p[0]},${p[1]}`).join(' ');
            return `<polyline points="${pts}" fill="none" stroke="${s.color || '#c92a4b'}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />`;
        }).join('');
    }

    // Рендеринг усіх блоків, стікерів та зображень
    function renderElements() {
        elementsLayer.innerHTML = '';
        state.elements.forEach((el, idx) => {
            const div = document.createElement('div');
            div.className = `board-item board-item-${el.type}` + (el.id === selectedElementId ? ' selected' : '');
            div.style.left = `${el.x}px`;
            div.style.top = `${el.y}px`;
            div.style.width = `${el.w}px`;
            div.style.height = `${el.h}px`;
            div.style.backgroundColor = el.color;
            div.style.zIndex = idx + 1;
            div.dataset.id = el.id;

            if (el.type === 'circle' || el.type === 'rect') {
                div.style.display = 'flex';
                div.style.alignItems = 'center';
                div.style.justifyContent = 'center';
                div.style.padding = '16px';
            }

            // Кнопка видалення
            const delBtn = document.createElement('button');
            delBtn.className = 'delete-item-btn';
            delBtn.innerHTML = '<i class="bi bi-x"></i>';
            delBtn.addEventListener('mousedown', e => {
                e.stopPropagation();
                pushHistory();
                state.elements = state.elements.filter(item => item.id !== el.id);
                state.connections = state.connections.filter(c => c.from !== el.id && c.to !== el.id);
                selectedElementId = null;
                renderAll();
                scheduleSave();
            });
            div.appendChild(delBtn);

            if (el.type === 'image') {
                const img = document.createElement('img');
                img.src = el.imageUrl;
                img.alt = 'Зображення на дошці';
                img.draggable = false;
                div.appendChild(img);
            } else {
                // Заголовок
                if (el.type === 'sticky' || el.type === 'card') {
                    const titleDiv = document.createElement('div');
                    titleDiv.className = 'board-item-title';
                    titleDiv.textContent = el.title || '';
                    titleDiv.addEventListener('dblclick', e => {
                        e.stopPropagation();
                        titleDiv.contentEditable = true;
                        titleDiv.focus();
                    });
                    titleDiv.addEventListener('blur', () => {
                        titleDiv.contentEditable = false;
                        pushHistory();
                        el.title = titleDiv.textContent;
                        scheduleSave();
                    });
                    div.appendChild(titleDiv);
                }

                // Текст
                const bodyDiv = document.createElement('div');
                bodyDiv.className = 'board-item-body';
                bodyDiv.textContent = el.text || '';
                bodyDiv.addEventListener('dblclick', e => {
                    e.stopPropagation();
                    bodyDiv.contentEditable = true;
                    bodyDiv.focus();
                });
                bodyDiv.addEventListener('blur', () => {
                    bodyDiv.contentEditable = false;
                    pushHistory();
                    el.text = bodyDiv.textContent;
                    scheduleSave();
                });
                div.appendChild(bodyDiv);
            }

            // Маркер зміни розміру
            const resizer = document.createElement('div');
            resizer.className = 'resize-handle';
            resizer.addEventListener('mousedown', e => {
                e.stopPropagation();
                pushHistory();
                resizeItem = el;
                resizeStart = { x: e.clientX, y: e.clientY, w: el.w, h: el.h };
            });
            div.appendChild(resizer);

            // Клік / Початок перетягування елемента
            div.addEventListener('mousedown', e => {
                if (e.target.isContentEditable) return;

                // Якщо активна гумка або малювання — пропускаємо подію до полотна
                if (currentTool === 'eraser' || currentTool === 'draw') {
                    return;
                }

                e.stopPropagation();

                if (currentTool === 'connect') {
                    if (!connectSourceId) {
                        connectSourceId = el.id;
                        selectedElementId = el.id;
                        renderElements();
                    } else if (connectSourceId !== el.id) {
                        pushHistory();
                        state.connections.push({
                            id: 'conn_' + Date.now(),
                            from: connectSourceId,
                            to: el.id
                        });
                        connectSourceId = null;
                        setTool('select');
                        renderAll();
                        scheduleSave();
                    }
                    return;
                }

                selectedElementId = el.id;
                renderElements();
                pushHistory();
                dragItem = el;
                const pt = screenToWorld(e.clientX, e.clientY);
                dragOffset = { x: pt.x - el.x, y: pt.y - el.y };
            });

            elementsLayer.appendChild(div);
        });
    }

    function renderAll() {
        renderConnections();
        renderStrokes();
        renderElements();
    }

    function setTool(toolName) {
        currentTool = toolName;
        connectSourceId = null;
        document.querySelectorAll('.tool-btn[data-tool]').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.tool === toolName);
        });
        if (toolName === 'pan') {
            workspace.style.cursor = 'grab';
        } else if (toolName === 'eraser') {
            workspace.style.cursor = 'cell';
        } else if (toolName === 'select') {
            workspace.style.cursor = 'default';
        } else {
            workspace.style.cursor = 'crosshair';
        }
    }

    // Перемикання інструментів
    document.querySelectorAll('.tool-btn[data-tool]').forEach(btn => {
        btn.addEventListener('click', () => setTool(btn.dataset.tool));
    });

    // Кнопка додавання зображення
    document.getElementById('btn-add-image').addEventListener('click', () => {
        imageInput.value = '';
        imageInput.click();
    });

    imageInput.addEventListener('change', e => {
        if (e.target.files && e.target.files[0]) {
            uploadAndPlaceImage(e.target.files[0]);
        }
    });

    // Вставка зображення з буфера обміну (Ctrl + V)
    window.addEventListener('paste', e => {
        if (e.target.isContentEditable) return;
        const items = (e.clipboardData || e.originalEvent.clipboardData).items;
        for (const item of items) {
            if (item.type.indexOf('image') !== -1) {
                const file = item.getAsFile();
                uploadAndPlaceImage(file);
                break;
            }
        }
    });

    // Вибір кольору
    document.querySelectorAll('.color-swatch').forEach(swatch => {
        swatch.addEventListener('click', () => {
            document.querySelectorAll('.color-swatch').forEach(s => s.classList.remove('selected'));
            swatch.classList.add('selected');
            selectedColor = swatch.dataset.color;

            if (selectedElementId) {
                const target = state.elements.find(e => e.id === selectedElementId);
                if (target && target.type !== 'image') {
                    pushHistory();
                    target.color = selectedColor;
                    renderElements();
                    scheduleSave();
                }
            }
        });
    });

    // Натискання на полотно
    workspace.addEventListener('mousedown', e => {
        if (e.button === 1 || currentTool === 'pan' || spacePressed) {
            isPanning = true;
            panStart = { x: e.clientX - panX, y: e.clientY - panY };
            workspace.style.cursor = 'grabbing';
            return;
        }

        const pt = screenToWorld(e.clientX, e.clientY);

        if (currentTool === 'eraser') {
            isErasing = true;
            erasedInCurrentDrag = false;
            eraseAtPoint(pt.x, pt.y);
            return;
        }

        if (currentTool === 'draw') {
            pushHistory();
            isDrawing = true;
            currentStroke = { color: selectedColor === '#25252b' ? '#d9385a' : selectedColor, points: [[pt.x, pt.y]] };
            state.strokes.push(currentStroke);
            renderStrokes();
            return;
        }

        if (['sticky', 'card', 'rect', 'circle'].includes(currentTool)) {
            pushHistory();
            const isCard = currentTool === 'card';
            const newEl = {
                id: 'el_' + Date.now(),
                type: currentTool,
                x: Math.round(pt.x - 100),
                y: Math.round(pt.y - 80),
                w: isCard ? 250 : 200,
                h: isCard ? 160 : 190,
                color: selectedColor,
                title: isCard ? 'Нова картка' : 'Нотатка',
                text: 'Двічі клікни для редагування...'
            };
            state.elements.push(newEl);
            selectedElementId = newEl.id;
            setTool('select');
            renderAll();
            scheduleSave();
            return;
        }

        selectedElementId = null;
        renderElements();
    });

    // Рух миші
    window.addEventListener('mousemove', e => {
        if (isPanning) {
            panX = e.clientX - panStart.x;
            panY = e.clientY - panStart.y;
            updateTransform();
            return;
        }

        if (isErasing) {
            const pt = screenToWorld(e.clientX, e.clientY);
            eraseAtPoint(pt.x, pt.y);
            return;
        }

        if (dragItem) {
            const pt = screenToWorld(e.clientX, e.clientY);
            dragItem.x = Math.round(pt.x - dragOffset.x);
            dragItem.y = Math.round(pt.y - dragOffset.y);
            const domEl = elementsLayer.querySelector(`[data-id="${dragItem.id}"]`);
            if (domEl) {
                domEl.style.left = `${dragItem.x}px`;
                domEl.style.top = `${dragItem.y}px`;
            }
            renderConnections();
            return;
        }

        if (resizeItem) {
            const dx = (e.clientX - resizeStart.x) / zoom;
            const dy = (e.clientY - resizeStart.y) / zoom;
            resizeItem.w = Math.max(80, Math.round(resizeStart.w + dx));
            resizeItem.h = Math.max(80, Math.round(resizeStart.h + dy));
            const domEl = elementsLayer.querySelector(`[data-id="${resizeItem.id}"]`);
            if (domEl) {
                domEl.style.width = `${resizeItem.w}px`;
                domEl.style.height = `${resizeItem.h}px`;
            }
            renderConnections();
            return;
        }

        if (isDrawing && currentStroke) {
            const pt = screenToWorld(e.clientX, e.clientY);
            currentStroke.points.push([Math.round(pt.x), Math.round(pt.y)]);
            renderStrokes();
        }
    });

    // Відпускання кнопки миші
    window.addEventListener('mouseup', () => {
        if (isPanning) {
            isPanning = false;
            workspace.style.cursor = currentTool === 'pan' ? 'grab' : 'default';
        }
        if (isErasing) {
            isErasing = false;
            if (erasedInCurrentDrag) {
                scheduleSave();
            }
        }
        if (dragItem || resizeItem || isDrawing) {
            dragItem = null;
            resizeItem = null;
            isDrawing = false;
            currentStroke = null;
            scheduleSave();
        }
    });

    // Зум колесом миші
    workspace.addEventListener('wheel', e => {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.1 : 0.9;
        const newZoom = Math.min(2.5, Math.max(0.35, zoom * factor));
        zoom = newZoom;
        updateTransform();
    }, { passive: false });

    document.getElementById('zoom-in').addEventListener('click', () => {
        zoom = Math.min(2.5, zoom + 0.15);
        updateTransform();
    });

    document.getElementById('zoom-out').addEventListener('click', () => {
        zoom = Math.max(0.35, zoom - 0.15);
        updateTransform();
    });

    document.getElementById('zoom-reset').addEventListener('click', () => {
        zoom = 1;
        panX = -1850;
        panY = -1900;
        updateTransform();
    });

    // Undo (Ctrl+Z) та очищення
    function undo() {
        if (historyStack.length === 0) return;
        state = JSON.parse(historyStack.pop());
        selectedElementId = null;
        renderAll();
        scheduleSave();
    }

    document.getElementById('btn-undo').addEventListener('click', undo);

    document.getElementById('btn-clear').addEventListener('click', () => {
        if (confirm('Очистити всі елементи та малюнки на цій дошці?')) {
            pushHistory();
            state = { elements: [], connections: [], strokes: [] };
            renderAll();
            scheduleSave();
        }
    });

    window.addEventListener('keydown', e => {
        if (e.target.isContentEditable) return;
        if (e.code === 'Space') spacePressed = true;
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
            e.preventDefault();
            undo();
        }
        if ((e.key === 'Delete' || e.key === 'Backspace') && selectedElementId) {
            pushHistory();
            state.elements = state.elements.filter(item => item.id !== selectedElementId);
            state.connections = state.connections.filter(c => c.from !== selectedElementId && c.to !== selectedElementId);
            selectedElementId = null;
            renderAll();
            scheduleSave();
        }
    });

    window.addEventListener('keyup', e => {
        if (e.code === 'Space') spacePressed = false;
    });

    // Перший запуск
    updateTransform();
    renderAll();
});