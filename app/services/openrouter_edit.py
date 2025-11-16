import os
import requests
import csv
from datetime import datetime

def edit_with_openrouter(content: str, model: str, prompt_path: str = "prompt.txt") -> str:
    """
    Gửi nội dung cho OpenRouter để biên tập lại theo prompt, và tính chi phí thật từ API.
    """
    print(f"[OPENROUTER] Bắt đầu biên tập nội dung với model {model}, độ dài: {len(content)} ký tự")

    usd_to_vnd = 25000  # Approximate exchange rate, can fetch from API if needed

    api_key = os.getenv("OPENROUTER_API_KEY")
    if not api_key:
        raise RuntimeError("Chưa cấu hình OPENROUTER_API_KEY trong .env")
    try:
        # Get pricing from models API
        pricing_resp = requests.get("https://openrouter.ai/api/v1/models", headers={"Authorization": f"Bearer {api_key}"})
        pricing_resp.raise_for_status()
        all_models = pricing_resp.json()["data"]
        model_data = next((m for m in all_models if m["id"] == model), None)
        if model_data:
            pricing = model_data.get("pricing", {})
            model_prices = {
                "input": float(pricing.get("prompt", 0)),
                "output": float(pricing.get("completion", 0))
            }
        else:
            model_prices = {"input": 0, "output": 0}

        with open(prompt_path, "r", encoding="utf-8") as f:
            prompt = f.read()
        full_prompt = prompt.replace("{content}", content)
        print(f"[OPENROUTER] Đã đọc prompt từ: {prompt_path}")
        url = "https://openrouter.ai/api/v1/chat/completions"
        headers = {
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
            "HTTP-Referer": "http://localhost",
            "X-Title": "Edit Novel Tool"
        }
        data = {
            "model": model,
            "messages": [
                {"role": "user", "content": full_prompt}
            ]
        }
        print(f"[OPENROUTER] Đang gửi yêu cầu đến OpenRouter API với model {model}...")
        resp = requests.post(url, headers=headers, json=data, timeout=120)
        resp.raise_for_status()
        result = resp.json()
        # Lấy kết quả trả về
        edited_text = result["choices"][0]["message"]["content"]
        print(f"[OPENROUTER] Đã nhận kết quả từ {model}, độ dài: {len(edited_text)} ký tự")

        # Calculate cost
        usage = result.get("usage", {})
        prompt_tokens = usage.get("prompt_tokens", 0)
        completion_tokens = usage.get("completion_tokens", 0)
        cost_usd = (prompt_tokens / 1000 * model_prices["input"]) + (completion_tokens / 1000 * model_prices["output"])
        cost_vnd = cost_usd * usd_to_vnd
        cost_log = f"[COST] Model {model} (${model_prices['input']:.6f} in/{model_prices['output']:.6f} out/1k): {prompt_tokens} prompt + {completion_tokens} completion = ${cost_usd:.6f} (~{cost_vnd:.0f} VND)"
        print(cost_log)
        # Log cost for statistics
        log_cost(model, cost_vnd)
        return edited_text, cost_log
    except Exception as e:
        print(f"[OPENROUTER ERROR] {e}")
        return "", ""


def log_cost(model: str, cost_vnd: float):
    """Log model usage cost to csv file for statistics."""
    try:
        log_file = os.path.join(os.path.dirname(__file__), '..', '..', 'logs', 'cost_log.csv')
        os.makedirs(os.path.dirname(log_file), exist_ok=True)
        # Write header if file doesn't exist
        file_exists = os.path.exists(log_file)
        with open(log_file, 'a', newline='', encoding='utf-8') as f:
            writer = csv.writer(f)
            if not file_exists:
                writer.writerow(['timestamp', 'model', 'cost_vnd'])
            writer.writerow([datetime.now().isoformat(), model, f"{cost_vnd:.0f}"])
    except Exception as e:
        print(f"[COST LOG ERROR] {e}")
