// Code generated from Apple Device Management. DO NOT EDIT.
package mdm

type CommandType string

const (
	CommandAccountConfiguration            CommandType = "AccountConfiguration"
	CommandActivationLockBypassCode        CommandType = "ActivationLockBypassCode"
	CommandActiveNSExtensions              CommandType = "ActiveNSExtensions"
	CommandApplyRedemptionCode             CommandType = "ApplyRedemptionCode"
	CommandAvailableOSUpdates              CommandType = "AvailableOSUpdates"
	CommandCancelEnhancedLogCollection     CommandType = "CancelEnhancedLogCollection"
	CommandCertificateList                 CommandType = "CertificateList"
	CommandClearActivationLockBypassCode   CommandType = "ClearActivationLockBypassCode"
	CommandClearPasscode                   CommandType = "ClearPasscode"
	CommandClearRestrictionsPassword       CommandType = "ClearRestrictionsPassword"
	CommandContentCachingInformation       CommandType = "ContentCachingInformation"
	CommandDeclarativeManagement           CommandType = "DeclarativeManagement"
	CommandDeleteUser                      CommandType = "DeleteUser"
	CommandDeviceConfigured                CommandType = "DeviceConfigured"
	CommandDeviceInformation               CommandType = "DeviceInformation"
	CommandDeviceLocation                  CommandType = "DeviceLocation"
	CommandDeviceLock                      CommandType = "DeviceLock"
	CommandDisableLostMode                 CommandType = "DisableLostMode"
	CommandDisableRemoteDesktop            CommandType = "DisableRemoteDesktop"
	CommandEnableLostMode                  CommandType = "EnableLostMode"
	CommandEnableRemoteDesktop             CommandType = "EnableRemoteDesktop"
	CommandEraseDevice                     CommandType = "EraseDevice"
	CommandInstallApplication              CommandType = "InstallApplication"
	CommandInstallEnterpriseApplication    CommandType = "InstallEnterpriseApplication"
	CommandInstallMedia                    CommandType = "InstallMedia"
	CommandInstallProfile                  CommandType = "InstallProfile"
	CommandInstallProvisioningProfile      CommandType = "InstallProvisioningProfile"
	CommandInstalledApplicationList        CommandType = "InstalledApplicationList"
	CommandInviteToProgram                 CommandType = "InviteToProgram"
	CommandLOMDeviceRequest                CommandType = "LOMDeviceRequest"
	CommandLOMSetupRequest                 CommandType = "LOMSetupRequest"
	CommandLogOutUser                      CommandType = "LogOutUser"
	CommandManagedApplicationAttributes    CommandType = "ManagedApplicationAttributes"
	CommandManagedApplicationConfiguration CommandType = "ManagedApplicationConfiguration"
	CommandManagedApplicationFeedback      CommandType = "ManagedApplicationFeedback"
	CommandManagedApplicationList          CommandType = "ManagedApplicationList"
	CommandManagedMediaList                CommandType = "ManagedMediaList"
	CommandNSExtensionMappings             CommandType = "NSExtensionMappings"
	CommandOSUpdateStatus                  CommandType = "OSUpdateStatus"
	CommandPlayLostModeSound               CommandType = "PlayLostModeSound"
	CommandProfileList                     CommandType = "ProfileList"
	CommandProvisioningProfileList         CommandType = "ProvisioningProfileList"
	CommandRefreshCellularPlans            CommandType = "RefreshCellularPlans"
	CommandRemoveApplication               CommandType = "RemoveApplication"
	CommandRemoveMedia                     CommandType = "RemoveMedia"
	CommandRemoveProfile                   CommandType = "RemoveProfile"
	CommandRemoveProvisioningProfile       CommandType = "RemoveProvisioningProfile"
	CommandRequestMirroring                CommandType = "RequestMirroring"
	CommandRestartDevice                   CommandType = "RestartDevice"
	CommandRestrictions                    CommandType = "Restrictions"
	CommandRotateFileVaultKey              CommandType = "RotateFileVaultKey"
	CommandScheduleOSUpdate                CommandType = "ScheduleOSUpdate"
	CommandScheduleOSUpdateScan            CommandType = "ScheduleOSUpdateScan"
	CommandSecurityInfo                    CommandType = "SecurityInfo"
	CommandSetAutoAdminPassword            CommandType = "SetAutoAdminPassword"
	CommandSetFirmwarePassword             CommandType = "SetFirmwarePassword"
	CommandSetRecoveryLock                 CommandType = "SetRecoveryLock"
	CommandSettings                        CommandType = "Settings"
	CommandShutDownDevice                  CommandType = "ShutDownDevice"
	CommandStopMirroring                   CommandType = "StopMirroring"
	CommandTriggerEnhancedLogCollection    CommandType = "TriggerEnhancedLogCollection"
	CommandUnlockUserAccount               CommandType = "UnlockUserAccount"
	CommandUserConfigured                  CommandType = "UserConfigured"
	CommandUserList                        CommandType = "UserList"
	CommandValidateApplications            CommandType = "ValidateApplications"
	CommandVerifyFirmwarePassword          CommandType = "VerifyFirmwarePassword"
	CommandVerifyRecoveryLock              CommandType = "VerifyRecoveryLock"
)

func (t CommandType) Valid() bool {
	switch t {
	case CommandAccountConfiguration, CommandActivationLockBypassCode, CommandActiveNSExtensions, CommandApplyRedemptionCode, CommandAvailableOSUpdates, CommandCancelEnhancedLogCollection, CommandCertificateList, CommandClearActivationLockBypassCode, CommandClearPasscode, CommandClearRestrictionsPassword, CommandContentCachingInformation, CommandDeclarativeManagement, CommandDeleteUser, CommandDeviceConfigured, CommandDeviceInformation, CommandDeviceLocation, CommandDeviceLock, CommandDisableLostMode, CommandDisableRemoteDesktop, CommandEnableLostMode, CommandEnableRemoteDesktop, CommandEraseDevice, CommandInstallApplication, CommandInstallEnterpriseApplication, CommandInstallMedia, CommandInstallProfile, CommandInstallProvisioningProfile, CommandInstalledApplicationList, CommandInviteToProgram, CommandLOMDeviceRequest, CommandLOMSetupRequest, CommandLogOutUser, CommandManagedApplicationAttributes, CommandManagedApplicationConfiguration, CommandManagedApplicationFeedback, CommandManagedApplicationList, CommandManagedMediaList, CommandNSExtensionMappings, CommandOSUpdateStatus, CommandPlayLostModeSound, CommandProfileList, CommandProvisioningProfileList, CommandRefreshCellularPlans, CommandRemoveApplication, CommandRemoveMedia, CommandRemoveProfile, CommandRemoveProvisioningProfile, CommandRequestMirroring, CommandRestartDevice, CommandRestrictions, CommandRotateFileVaultKey, CommandScheduleOSUpdate, CommandScheduleOSUpdateScan, CommandSecurityInfo, CommandSetAutoAdminPassword, CommandSetFirmwarePassword, CommandSetRecoveryLock, CommandSettings, CommandShutDownDevice, CommandStopMirroring, CommandTriggerEnhancedLogCollection, CommandUnlockUserAccount, CommandUserConfigured, CommandUserList, CommandValidateApplications, CommandVerifyFirmwarePassword, CommandVerifyRecoveryLock:
		return true
	}
	return false
}

type CheckInType string

const (
	CheckInAuthenticate          CheckInType = "Authenticate"
	CheckInCheckOut              CheckInType = "CheckOut"
	CheckInDeclarativeManagement CheckInType = "DeclarativeManagement"
	CheckInGetBootstrapToken     CheckInType = "GetBootstrapToken"
	CheckInGetToken              CheckInType = "GetToken"
	CheckInReturnToService       CheckInType = "ReturnToService"
	CheckInSetBootstrapToken     CheckInType = "SetBootstrapToken"
	CheckInTokenUpdate           CheckInType = "TokenUpdate"
	CheckInUserAuthenticate      CheckInType = "UserAuthenticate"
)

func (t CheckInType) Valid() bool {
	switch t {
	case CheckInAuthenticate, CheckInCheckOut, CheckInDeclarativeManagement, CheckInGetBootstrapToken, CheckInGetToken, CheckInReturnToService, CheckInSetBootstrapToken, CheckInTokenUpdate, CheckInUserAuthenticate:
		return true
	}
	return false
}
