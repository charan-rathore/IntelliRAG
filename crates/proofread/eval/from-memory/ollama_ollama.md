# How does Ollama decide how many layers go on the GPU?

Scheduling is in `server/sched.go`. `Scheduler.GetRunner()` queues the request and `processPending()` works through it. Fit is estimated by `PredictServerFit()` and `EstimateGPULayers()` in `llm/memory.go`, using sizes read from the GGUF file by `fs/ggml/ggml.go`.

GPU discovery is in `discover/gpu.go`, with `GetGPUInfo()`. The runner process is started by `NewLlamaServer()` in `llm/server.go`. Environment settings are read in `envconfig/config.go`: `OLLAMA_NUM_PARALLEL`, `OLLAMA_MAX_LOADED_MODELS`, `OLLAMA_KEEP_ALIVE`, `OLLAMA_GPU_OVERHEAD` and `OLLAMA_GPU_LAYERS`.

You can force a value with the `num_gpu` option in a Modelfile. The HTTP handlers are in `server/routes.go`, with `GenerateHandler()` and `ChatHandler()`. Tests are in `server/sched_test.go`.
