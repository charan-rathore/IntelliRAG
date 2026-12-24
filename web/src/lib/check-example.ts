import type { Checked } from "./proofread.server";

/** Claude Opus 5.6 wrote this from memory on 24 December 2026, without looking. The marks are what the checker said that day. */
export const EXAMPLE: Checked & { answer: string } = {
  "repo": "ollama/ollama",
  "commit": "e26e8ad74e547a85e3c723c7410cee2ffe87cedf",
  "files": 2171,
  "answer": "# How does Ollama decide how many layers go on the GPU?\n\nScheduling is in `server/sched.go`. `Scheduler.GetRunner()` queues the request and `processPending()` works through it. Fit is estimated by `PredictServerFit()` and `EstimateGPULayers()` in `llm/memory.go`, using sizes read from the GGUF file by `fs/ggml/ggml.go`.\n\nGPU discovery is in `discover/gpu.go`, with `GetGPUInfo()`. The runner process is started by `NewLlamaServer()` in `llm/server.go`. Environment settings are read in `envconfig/config.go`: `OLLAMA_NUM_PARALLEL`, `OLLAMA_MAX_LOADED_MODELS`, `OLLAMA_KEEP_ALIVE` and `OLLAMA_GPU_OVERHEAD`.\n\nYou can force a value with the `num_gpu` option in a Modelfile. The HTTP handlers are in `server/routes.go`, with `GenerateHandler()` and `ChatHandler()`. Tests are in `server/sched_test.go`.\n",
  "marks": [
    {
      "rule": "path",
      "text": "server/sched.go",
      "at": [
        75,
        90
      ],
      "verdict": "found",
      "place": {
        "path": "server/sched.go"
      }
    },
    {
      "rule": "name",
      "text": "Scheduler.GetRunner()",
      "at": [
        94,
        115
      ],
      "verdict": "unsure",
      "why": "GetRunner isn't here. Maybe a library's?"
    },
    {
      "rule": "name",
      "text": "processPending()",
      "at": [
        141,
        157
      ],
      "verdict": "found",
      "place": {
        "path": "server/sched.go",
        "line": 286
      }
    },
    {
      "rule": "name",
      "text": "PredictServerFit()",
      "at": [
        198,
        216
      ],
      "verdict": "missing"
    },
    {
      "rule": "name",
      "text": "EstimateGPULayers()",
      "at": [
        223,
        242
      ],
      "verdict": "missing"
    },
    {
      "rule": "path",
      "text": "llm/memory.go",
      "at": [
        248,
        261
      ],
      "verdict": "missing",
      "closest": "mlx/memory.go"
    },
    {
      "rule": "path",
      "text": "fs/ggml/ggml.go",
      "at": [
        304,
        319
      ],
      "verdict": "missing"
    },
    {
      "rule": "path",
      "text": "discover/gpu.go",
      "at": [
        344,
        359
      ],
      "verdict": "found",
      "place": {
        "path": "discover/gpu.go"
      }
    },
    {
      "rule": "name",
      "text": "GetGPUInfo()",
      "at": [
        368,
        380
      ],
      "verdict": "missing"
    },
    {
      "rule": "name",
      "text": "NewLlamaServer()",
      "at": [
        417,
        433
      ],
      "verdict": "found",
      "place": {
        "path": "llm/server.go",
        "line": 107
      }
    },
    {
      "rule": "path",
      "text": "llm/server.go",
      "at": [
        439,
        452
      ],
      "verdict": "found",
      "place": {
        "path": "llm/server.go"
      }
    },
    {
      "rule": "path",
      "text": "envconfig/config.go",
      "at": [
        489,
        508
      ],
      "verdict": "found",
      "place": {
        "path": "envconfig/config.go"
      }
    },
    {
      "rule": "name",
      "text": "OLLAMA_NUM_PARALLEL",
      "at": [
        512,
        531
      ],
      "verdict": "found",
      "place": {
        "path": "cmd/cmd.go",
        "line": 2873
      }
    },
    {
      "rule": "name",
      "text": "OLLAMA_MAX_LOADED_MODELS",
      "at": [
        535,
        559
      ],
      "verdict": "found",
      "place": {
        "path": "cmd/cmd.go",
        "line": 2869
      }
    },
    {
      "rule": "name",
      "text": "OLLAMA_KEEP_ALIVE",
      "at": [
        563,
        580
      ],
      "verdict": "found",
      "place": {
        "path": "cmd/cmd.go",
        "line": 2868
      }
    },
    {
      "rule": "name",
      "text": "OLLAMA_GPU_OVERHEAD",
      "at": [
        587,
        606
      ],
      "verdict": "found",
      "place": {
        "path": "cmd/cmd.go",
        "line": 2881
      }
    },
    {
      "rule": "name",
      "text": "num_gpu",
      "at": [
        642,
        649
      ],
      "verdict": "found",
      "place": {
        "path": "api/types.go",
        "line": 737
      }
    },
    {
      "rule": "path",
      "text": "server/routes.go",
      "at": [
        700,
        716
      ],
      "verdict": "found",
      "place": {
        "path": "server/routes.go"
      }
    },
    {
      "rule": "name",
      "text": "GenerateHandler()",
      "at": [
        725,
        742
      ],
      "verdict": "found",
      "place": {
        "path": "server/routes.go",
        "line": 309
      }
    },
    {
      "rule": "name",
      "text": "ChatHandler()",
      "at": [
        749,
        762
      ],
      "verdict": "found",
      "place": {
        "path": "server/routes.go",
        "line": 3098
      }
    },
    {
      "rule": "path",
      "text": "server/sched_test.go",
      "at": [
        779,
        799
      ],
      "verdict": "found",
      "place": {
        "path": "server/sched_test.go"
      }
    }
  ]
};
