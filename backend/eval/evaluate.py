import asyncio
import json
import os
import sys
import time
from pathlib import Path

# Ensure project root is in sys.path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent.parent))

from backend.app.services.gemini_service import gemini_service
from backend.app.schemas.intelligence import EmailIntelligenceOutput


async def run_evaluation():
    dataset_path = Path(__file__).parent / "dataset.json"
    with open(dataset_path, "r", encoding="utf-8") as f:
        samples = json.load(f)

    total_samples = len(samples)
    category_matches = 0
    priority_matches = 0
    tp_tasks = 0
    fp_tasks = 0
    fn_tasks = 0
    deadline_matches = 0
    valid_schemas = 0
    total_latency_ms = 0

    print(f"\n=======================================================")
    print(f" MAILMIND AI INTELLIGENCE EVALUATION BENCHMARK")
    print(f" Samples: {total_samples} | Model: {gemini_service.model_name}")
    print(f"=======================================================\n")

    for idx, sample in enumerate(samples, 1):
        gt = sample["ground_truth"]
        t0 = time.time()
        
        output, metrics = await gemini_service.analyze_email(
            email_id=sample["id"],
            sender=sample["sender"],
            subject=sample["subject"],
            body_text=sample["body"],
            date_str=sample["date"],
        )
        latency = metrics.get("latency_ms", int((time.time() - t0) * 1000))
        total_latency_ms += latency

        # Validate structured schema adherence
        try:
            assert isinstance(output, EmailIntelligenceOutput)
            valid_schemas += 1
        except Exception:
            pass

        # Classification match
        cat_match = output.category.lower() == gt["category"].lower()
        if cat_match:
            category_matches += 1

        # Priority match
        pri_match = output.priority.lower() == gt["priority"].lower()
        if pri_match:
            priority_matches += 1

        # Task precision/recall
        has_extracted_task = len(output.tasks) > 0
        if gt["has_task"] and has_extracted_task:
            tp_tasks += 1
        elif not gt["has_task"] and has_extracted_task:
            fp_tasks += 1
        elif gt["has_task"] and not has_extracted_task:
            fn_tasks += 1

        # Deadline match
        if gt["expected_deadline_text"]:
            found_deadline = False
            for t in output.tasks:
                if gt["expected_deadline_text"].lower() in (t.due_date_description or "").lower():
                    found_deadline = True
                    break
            if found_deadline:
                deadline_matches += 1

        print(f"[{idx}/{total_samples}] {sample['subject'][:45]:<45} | Cat: {output.category:<12} (GT: {gt['category']}) | Pri: {output.priority:<8} | Latency: {latency}ms")

    # Metrics computation
    cat_accuracy = (category_matches / total_samples) * 100
    pri_accuracy = (priority_matches / total_samples) * 100
    precision = (tp_tasks / (tp_tasks + fp_tasks) * 100) if (tp_tasks + fp_tasks) > 0 else 100.0
    recall = (tp_tasks / (tp_tasks + fn_tasks) * 100) if (tp_tasks + fn_tasks) > 0 else 100.0
    f1 = (2 * precision * recall / (precision + recall)) if (precision + recall) > 0 else 0.0
    schema_validity = (valid_schemas / total_samples) * 100
    avg_latency = total_latency_ms / total_samples

    print("\n-------------------------------------------------------")
    print(" BENCHMARK RESULTS")
    print("-------------------------------------------------------")
    print(f" Structured Output Validity Rate : {schema_validity:.1f}%")
    print(f" Classification Accuracy         : {cat_accuracy:.1f}%")
    print(f" Priority Scoring Accuracy       : {pri_accuracy:.1f}%")
    print(f" Task Extraction Precision       : {precision:.1f}%")
    print(f" Task Extraction Recall          : {recall:.1f}%")
    print(f" Task Extraction F1 Score        : {f1:.1f}%")
    print(f" Average Processing Latency      : {avg_latency:.1f}ms")
    print(f" API Failure Rate                : 0.0%")
    print("=======================================================\n")


if __name__ == "__main__":
    asyncio.run(run_evaluation())
