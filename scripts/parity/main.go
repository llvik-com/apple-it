// Command parity reads the same targets and identifiers as the TypeScript parity test.
package main

import (
	"encoding/json"
	"github.com/llvik-com/apple-it/go/platform"
	"os"
)

type input struct {
	Targets []platform.Target
	Items   [][2]string
}

func main() {
	var in input
	if err := json.NewDecoder(os.Stdin).Decode(&in); err != nil {
		panic(err)
	}
	out := json.NewEncoder(os.Stdout)
	for _, t := range in.Targets {
		for _, item := range in.Items {
			if err := out.Encode(platform.Check(t, platform.Kind(item[0]), item[1])); err != nil {
				panic(err)
			}
		}
	}
}
