# Apple IT for Go

One server-side SDK for Apple Business, Automated Device Enrollment, MDM, profiles, declarative device management, APNs and Apps and Books. Requires Go 1.22 or later. XML property lists use `howett.net/plist`.

## Install

```sh
go get github.com/llvik-com/apple-it/go@v1.2.0
```

## Platform checks

The [platform guide](https://github.com/llvik-com/apple-it/blob/main/PLATFORMS.md) covers iOS, iPadOS, macOS, tvOS, watchOS and visionOS. Supply the actual OS version, channel, enrollment state and granted rights.

```go
package example

import (
    "github.com/llvik-com/apple-it/go/mdm"
    "github.com/llvik-com/apple-it/go/platform"
    "github.com/llvik-com/apple-it/go/profiles"
)

func inventory() (mdm.Dictionary, error) {
    phone := platform.Target{
        Platform: platform.IOS, Version: "18.2", Enrollment: platform.Automated,
        Supervised: true, AccessRights: 16,
    }
    return platform.Command(phone, "inventory-1", mdm.CommandDeviceInformation,
        mdm.Dictionary{"Queries": []string{"OSVersion"}})
}

func restrictions(phone platform.Target) (profiles.Dictionary, error) {
    id := profiles.Identity{
        Identifier: "org.example.policy",
        UUID: "79f00115-c20d-421a-ba68-20fe457bdce1",
    }
    return platform.IOSPayloadApplicationaccess.Build(phone, id,
        profiles.Dictionary{"allowAirDrop": false})
}
```

## Device management

```go
package example

import (
    "context"
    "net/http"

    "github.com/llvik-com/apple-it/go/ade"
    "github.com/llvik-com/apple-it/go/apns"
    "github.com/llvik-com/apple-it/go/mdm"
)

func Account(ctx context.Context, signedHeader string) (map[string]any, error) {
    session, err := ade.Session(ctx, signedHeader, nil)
    if err != nil {
        return nil, err
    }
    var account map[string]any
    client := ade.Client{SessionToken: session}
    err = client.Request(ctx, ade.GetAccount, ade.Params{}, &account)
    return account, err
}

func Query() (mdm.Dictionary, error) {
    return mdm.Command("inventory-1", mdm.CommandDeviceInformation,
        mdm.Dictionary{"Queries": []string{"SerialNumber", "OSVersion"}})
}

func Notify(ctx context.Context, tr http.RoundTripper, message apns.Message) (string, error) {
    return apns.Wake(ctx, message, tr)
}
```

Use an HTTP/2 transport with the appropriate MDM client certificate for each organization. Use `mdm.EncodeCommand`, `mdm.ParsePlist` and `profiles.Encode` for XML property lists. See the [module guide](https://github.com/llvik-com/apple-it#modules) for DDM synchronization, Apps and Books, credentials and application responsibilities.

## Automated enrollment and device messages

```go
package example

import (
    "context"
    "time"

    "github.com/llvik-com/apple-it/go/ade"
)

func Inventory(ctx context.Context, clearToken []byte, checkOwnership func() error) (map[string]any, error) {
    token, _, err := ade.ParseToken(clearToken, time.Now())
    if err != nil {
        return nil, err
    }
    conn := ade.NewConnection(token, nil, "")
    return conn.Do(ctx, ade.FetchDevices, map[string]int{"limit": 100}, checkOwnership)
}
```

Use a separate connection per enrollment server, sequentially. The connection signs GET /session, handles replacement session headers and retries a single 401. The hook runs before each session exchange and device request. The managed connection accepts `GetAccount`, `FetchDevices`, `SyncDevices`, `DefineProfile` and `AssignProfile`. Use `ade.Client` with an existing session for the other operations.

Use `apns.NewRequest` with a dedicated mTLS client and disabled redirects. Call `apns.Classify` before closing the response body to obtain retry delays and invalidation timestamps. Your service decides whether to retry or invalidate the active device token. `profiles.ParseConfigurationProfile` checks unsigned system profiles without MDM or declarations payloads. Signing, CMS decryption and private key custody stay with your service.

## Apple Business API

### List devices

Supply a [short-lived OAuth access token](https://developer.apple.com/documentation/apple-school-and-business-manager-api/implementing-oauth-for-the-apple-school-manager-and-apple-business-api) from your server's Apple Business API account.

```go
package main

import (
    "context"
    "fmt"
    "log"
    "net/url"
    "os"

    apple "github.com/llvik-com/apple-it/go/business"
)

func main() {
    client := apple.Client{Token: os.Getenv("APPLE_BUSINESS_ACCESS_TOKEN")}
    var page struct {
        Data []struct{ ID string }
    }
    params := apple.Params{Query: url.Values{"limit": {"50"}}}
    if err := client.Request(context.Background(), apple.ListDevices, params, &page); err != nil {
        log.Fatal(err)
    }
    for _, device := range page.Data {
        fmt.Println(device.ID)
    }
}
```

Use `Params.ID` to fill a path parameter, `Params.Query` for filters and pagination, and `Params.Body` for the complete JSON request body. For example, `apple.GetDevice` takes `apple.Params{ID: serial}`. The operation constants are listed in [operations.go](business/operations.go). Consult Apple for attributes and account permissions.

Requests target `api-business.apple.com`. The client does not follow redirects, follow pagination URLs or retry mutations. It has a 10-second request timeout and a 2 MiB response limit. HTTP 204 leaves the output unchanged. HTTP errors are returned as `apple.StatusError`. Use `errors.As` to inspect the status code. Pass a custom `http.RoundTripper` through `Client.Transport` to test without live API calls.

Keep credentials on the server. This project is independent of Apple Inc.
