let currentAbortController = null;
let isPaused = false;
let processLogs = [];
let allModels = [];
let allProviders = {};

document.addEventListener('DOMContentLoaded', async function() {
    await loadModels();
    await loadAllModels();
});

async function loadModels() {
    try {
        const response = await fetch('/models');
        if (response.ok) {
            allModels = await response.json();
            populateSelect(allModels);
            await loadSavedModel();
        } else {
            console.error('Failed to load models');
            document.getElementById('ai_model').innerHTML = '<option value="">Không tải được models</option>';
        }
    } catch (error) {
        console.error('Error loading models:', error);
        document.getElementById('ai_model').innerHTML = '<option value="">Lỗi tải models</option>';
    }
}

async function loadAllModels() {
    try {
        const response = await fetch('/all_models');
        if (response.ok) {
            allProviders = await response.json();
            populateSidebar(allProviders);
        } else {
            console.error('Failed to load all models');
            document.getElementById('models-container').innerText = 'Không tải được models';
        }
    } catch (error) {
        console.error('Error loading all models:', error);
        document.getElementById('models-container').innerText = 'Lỗi tải models';
    }
}

function populateSidebar(providers) {
    const container = document.getElementById('models-container');
    container.innerHTML = '';
    let selectedModel = document.getElementById('ai_model').value;
    Object.keys(providers).sort().forEach(provider => {
        const providerDiv = document.createElement('div');
        providerDiv.className = 'provider';
        const providerHeader = document.createElement('h3');
        providerHeader.textContent = provider.toUpperCase();
        providerHeader.addEventListener('click', () => {
            const modelsDiv = providerDiv.querySelector('.models');
            modelsDiv.style.display = modelsDiv.style.display === 'none' ? 'block' : 'none';
        });
        providerDiv.appendChild(providerHeader);
        const modelsDiv = document.createElement('div');
        modelsDiv.className = 'models';
        providers[provider].forEach(model => {
            const modelDiv = document.createElement('div');
            modelDiv.className = 'model';
            const priceIn = '$' + model.pricing.input.toFixed(8) + '/1k in';
            const priceOut = '$' + model.pricing.output.toFixed(8) + '/1k out';
            modelDiv.textContent = `${model.name} (${priceIn}, ${priceOut})`;
            modelDiv.setAttribute('data-id', model.id);
            if (model.id === selectedModel) {
                modelDiv.classList.add('selected');
            }
            modelDiv.addEventListener('click', async () => {
                document.getElementById('ai_model').value = model.id;
                document.querySelectorAll('.model.selected').forEach(el => el.classList.remove('selected'));
                modelDiv.classList.add('selected');
                await saveModel(model.id);
            });
            modelsDiv.appendChild(modelDiv);
        });
        providerDiv.appendChild(modelsDiv);
        container.appendChild(providerDiv);
    });
}

function populateSelect(models) {
    const select = document.getElementById('ai_model');
    select.innerHTML = '<option value="">Chọn AI model...</option>';
    models.forEach(model => {
        const option = document.createElement('option');
        option.value = model.id;
        option.textContent = model.name;
        select.appendChild(option);
    });
}

async function loadSavedModel() {
    try {
        const response = await fetch('/get_saved_model');
        if (response.ok) {
            const savedModel = await response.text();
            if (savedModel) {
                document.getElementById('ai_model').value = savedModel;
            }
        }
    } catch (error) {
        console.error('Error loading saved model:', error);
    }
}

document.getElementById('ai_model').addEventListener('change', async function() {
    const selectedModel = this.value;
    if (selectedModel) {
        await saveModel(selectedModel);
        updateSidebarSelection(selectedModel);
    }
});

function updateSidebarSelection(modelId) {
    document.querySelectorAll('.model.selected').forEach(el => el.classList.remove('selected'));
    const modelDiv = document.querySelector(`.model[data-id="${modelId}"]`);
    if (modelDiv) {
        modelDiv.classList.add('selected');
    }
}

async function saveModel(model) {
    try {
        await fetch('/save_model', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ model })
        });
    } catch (error) {
        console.error('Error saving model:', error);
    }
}

document.getElementById('edit-form').onsubmit = async function(e) {
    e.preventDefault();
    document.getElementById('progress-bar').style.display = 'block';
    document.getElementById('control-buttons').style.display = 'block';
    document.getElementById('pause-btn').style.display = 'inline-block';
    document.getElementById('resume-btn').style.display = 'none';
    document.getElementById('progress').style.width = '0%';
    document.getElementById('progress').innerText = '0%';
    document.getElementById('log').innerText = '';
    
    isPaused = false;
    processLogs = [];
    currentAbortController = new AbortController();
    const formData = new FormData(this);
    
    // Show pause button
    document.getElementById('pause-btn').style.display = 'inline-block';
    document.getElementById('resume-btn').style.display = 'none';
    
    // Send data to backend
    try {
        const resp = await fetch('/process', {
            method: 'POST',
            body: formData,
            signal: currentAbortController.signal
        });
        
        const reader = resp.body.getReader();
        const decoder = new TextDecoder();
        
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            
            const text = decoder.decode(value);
            processLogs.push(text);
            document.getElementById('log').innerText += text;
            
            // Scroll to bottom
            const logElement = document.getElementById('log');
            logElement.scrollTop = logElement.scrollHeight;
        }
        
        document.getElementById('progress').style.width = '100%';
        document.getElementById('progress').innerText = '100%';
        document.getElementById('log').innerText += '\n✅ Hoàn thành!\n';
    } catch (err) {
        if (err.name === 'AbortError') {
            document.getElementById('log').innerText += '\n⚠️ Quá trình đã bị tạm dừng\n';
            document.getElementById('pause-btn').style.display = 'none';
            document.getElementById('resume-btn').style.display = 'inline-block';
        } else {
            document.getElementById('log').innerText = 'Lỗi gửi dữ liệu: ' + err;
        }
    }
};

// Pause button functionality
document.getElementById('pause-btn').onclick = function() {
    if (currentAbortController) {
        currentAbortController.abort();
        isPaused = true;
        document.getElementById('pause-btn').style.display = 'none';
        document.getElementById('resume-btn').style.display = 'inline-block';
        document.getElementById('log').innerText += '\n⏸️ Đã tạm dừng xử lý...\n';
    }
};

// Resume button functionality
document.getElementById('resume-btn').onclick = async function() {
    document.getElementById('log').innerText += '\n▶️ Đang tiếp tục xử lý...\n';
    document.getElementById('resume-btn').style.display = 'none';
    document.getElementById('pause-btn').style.display = 'inline-block';
    // In a real implementation, you would need to send a request to resume processing
    // For now, we'll just simulate the resume functionality
    document.getElementById('log').innerText += '💡 Tính năng tiếp tục sẽ được triển khai trong phiên bản tiếp theo\n';
};
