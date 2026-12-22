# Workflows

The current backend accepts a persisted workflow definition with one to eight ordered steps: approved GET request, typed selection, bounded array filter, or merge; references can only point to earlier steps. It rejects arbitrary code and requires explicit confirmation to run. The current dashboard lists workflows but does not yet include a visual editor or a complete JSON import/export authoring flow. Only compose a request node from an endpoint already approved in APIForge.
