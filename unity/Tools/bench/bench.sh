#!/bin/bash
# Tests the car's physics in a few seconds, without Unity running. From the project folder: bash Tools/bench/bench.sh [test ...]
# tests: line turn step arrow slide thumb mash laps laps:mco,bel trace:ita:20 (all of them when none is named)
U="${UNITY_DATA:-/c/Program Files/Unity/Hub/Editor/6000.3.31f1/Editor/Data}"; F="$U/NetCoreRuntime/shared/Microsoft.NETCore.App/6.0.21"
cd "$(dirname "$0")/../.." || exit 1; O="${TMPDIR:-/tmp}/pw-bench"; mkdir -p "$O"
R=(); for d in "$F"/System*.dll "$F"/netstandard.dll "$F"/mscorlib.dll "$F"/Microsoft.CSharp.dll; do case "$d" in *Native*) ;; *) R+=("-r:$(cygpath -w "$d")");; esac; done
"$U/NetCoreRuntime/dotnet.exe" "$U/DotNetSdkRoslyn/csc.dll" -nologo -langversion:9.0 -optimize+ -nowarn:CS1701,CS1702,CS0649,CS0169,CS0414,CS0219 -nostdlib "${R[@]}" -out:"$(cygpath -w "$O/bench.dll")" Tools/bench/Bench.cs Assets/Scripts/Vehicle.cs Assets/Scripts/RaceLine.cs Assets/Scripts/Setups.cs || exit 1
echo '{"runtimeOptions":{"tfm":"net6.0","framework":{"name":"Microsoft.NETCore.App","version":"6.0.21"}}}' > "$O/bench.runtimeconfig.json"
[ $# -gt 0 ] || set -- line turn step arrow slide thumb mash laps
i=0; for t in "$@"; do i=$((i+1)); "$U/NetCoreRuntime/dotnet.exe" "$(cygpath -w "$O/bench.dll")" ${t//:/ } > "$O/$i.txt" 2>&1 & done; wait     # tests run side by side
i=0; for t in "$@"; do i=$((i+1)); echo "== $t"; cat "$O/$i.txt"; done
