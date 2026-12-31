package ai.opencode.app

import ai.opencode.app.embedded.EmbeddedAvailability
import ai.opencode.app.embedded.EmbeddedServerGate
import ai.opencode.core.store.StoreOf
import ai.opencode.core.store.observe
import ai.opencode.core.ui.OpenCodePrimaryButton
import ai.opencode.core.ui.OpenCodeTextStyles
import ai.opencode.core.ui.OpenCodeTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp

/**
 * SHΞN: the embedded-server card on the Servers screen, above the saved external servers.
 * External connection is unchanged in both flavors; this card only adds (Full) or explains
 * (Universal / unsupported ABI) the on-phone option and guides to an external server instead.
 */
@Composable
internal fun EmbeddedServerCard(store: StoreOf<AppFeature.State, AppFeature.Action>) {
    val availability = remember { embeddedAvailability() }
    val starting by store.observe { it.embeddedStarting }
    val error by store.observe { it.embeddedError }
    val progress by store.observe { it.connectionProgressLabel }

    val (title, detail) = when (availability) {
        EmbeddedAvailability.Available ->
            stringResource(R.string.app_shen_this_phone) to
                stringResource(R.string.app_shen_this_phone_detail)
        EmbeddedAvailability.UnsupportedAbi ->
            stringResource(R.string.app_shen_unsupported_abi_title) to
                stringResource(
                    R.string.app_shen_unsupported_abi_detail,
                    EmbeddedServerGate.supportedAbis.joinToString(", ").ifEmpty { "unknown" },
                )
        EmbeddedAvailability.NotInThisFlavor ->
            if (EmbeddedServerGate.hasRequiredAbi) {
                stringResource(R.string.app_shen_universal_title) to
                    stringResource(R.string.app_shen_universal_detail)
            } else {
                stringResource(R.string.app_shen_unsupported_abi_title) to
                    stringResource(
                        R.string.app_shen_unsupported_abi_detail,
                        EmbeddedServerGate.supportedAbis.joinToString(", ").ifEmpty { "unknown" },
                    )
            }
        EmbeddedAvailability.RuntimeMissing ->
            stringResource(R.string.app_shen_runtime_missing_title) to
                stringResource(R.string.app_shen_runtime_missing_detail)
    }

    Surface(
        shape = RoundedCornerShape(20.dp),
        color = MaterialTheme.colorScheme.surfaceContainerHigh,
        contentColor = OpenCodeTheme.colors.text,
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(title, style = OpenCodeTextStyles.headline)
            Text(detail, style = OpenCodeTextStyles.body, color = OpenCodeTheme.colors.secondaryText)
            error?.let {
                Text(it, style = OpenCodeTextStyles.body, color = OpenCodeTheme.colors.warning)
            }
            if (availability == EmbeddedAvailability.Available) {
                OpenCodePrimaryButton(
                    onClick = { store.send(AppFeature.Action.EmbeddedServerTapped) },
                    enabled = !starting && progress == null,
                ) {
                    if (starting) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp)
                            Spacer(Modifier.width(10.dp))
                            Text(stringResource(R.string.app_shen_embedded_starting))
                        }
                    } else {
                        Text(stringResource(R.string.app_shen_this_phone_connect))
                    }
                }
            }
        }
    }
}

/**
 * SHΞN: key-bank + Tuning card on the Servers screen. Account keys are the
 * user's own; the oc-keybank plugin in the embedded server rotates them
 * seamlessly when credit runs out. On external servers the same plugin and
 * skills are installed on that server once — this card explains that instead
 * of pretending the client can rotate a remote server's keys.
 */
@Composable
internal fun ShenKeyBankCard() {
    val availability = remember { embeddedAvailability() }
    val manifest = remember { ai.opencode.app.embedded.ShenTuning.manifest() }
    var masked by androidx.compose.runtime.remember {
        androidx.compose.runtime.mutableStateOf(ai.opencode.app.embedded.ShenKeyBank.maskedKeys())
    }
    var draft by androidx.compose.runtime.remember { androidx.compose.runtime.mutableStateOf("") }
    var invalid by androidx.compose.runtime.remember { androidx.compose.runtime.mutableStateOf(false) }

    Surface(
        shape = RoundedCornerShape(20.dp),
        color = MaterialTheme.colorScheme.surfaceContainerHigh,
        contentColor = OpenCodeTheme.colors.text,
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(stringResource(R.string.app_shen_keybank_title), style = OpenCodeTextStyles.headline)
            Text(
                stringResource(R.string.app_shen_keybank_detail),
                style = OpenCodeTextStyles.body,
                color = OpenCodeTheme.colors.secondaryText,
            )
            manifest?.let {
                Text(
                    stringResource(R.string.app_shen_tuning_detail, it.skills.size, it.setups.size),
                    style = OpenCodeTextStyles.body,
                    color = OpenCodeTheme.colors.secondaryText,
                )
            }
            if (availability != EmbeddedAvailability.Available) {
                Text(
                    stringResource(R.string.app_shen_keybank_external_detail),
                    style = OpenCodeTextStyles.body,
                    color = OpenCodeTheme.colors.secondaryText,
                )
            }
            if (masked.isEmpty()) {
                Text(
                    stringResource(R.string.app_shen_keybank_empty),
                    style = OpenCodeTextStyles.body,
                    color = OpenCodeTheme.colors.secondaryText,
                )
            } else {
                Text(
                    stringResource(R.string.app_shen_keybank_count, masked.size),
                    style = OpenCodeTextStyles.body,
                    color = OpenCodeTheme.colors.secondaryText,
                )
                masked.forEachIndexed { index, key ->
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(key, style = OpenCodeTextStyles.body, modifier = Modifier.weight(1f))
                        ai.opencode.core.ui.OpenCodeSecondaryButton(onClick = {
                            ai.opencode.app.embedded.ShenKeyBank.removeAt(index)
                            masked = ai.opencode.app.embedded.ShenKeyBank.maskedKeys()
                        }) {
                            Text(stringResource(R.string.app_shen_keybank_remove))
                        }
                    }
                }
            }
            androidx.compose.material3.OutlinedTextField(
                value = draft,
                onValueChange = { draft = it; invalid = false },
                label = { Text(stringResource(R.string.app_shen_keybank_hint)) },
                singleLine = true,
                visualTransformation = androidx.compose.ui.text.input.PasswordVisualTransformation(),
                modifier = Modifier.fillMaxWidth(),
            )
            if (invalid) {
                Text(
                    stringResource(R.string.app_shen_keybank_invalid),
                    style = OpenCodeTextStyles.body,
                    color = OpenCodeTheme.colors.warning,
                )
            }
            OpenCodePrimaryButton(
                onClick = {
                    if (ai.opencode.app.embedded.ShenKeyBank.addKey(draft)) {
                        draft = ""
                        masked = ai.opencode.app.embedded.ShenKeyBank.maskedKeys()
                    } else {
                        invalid = true
                    }
                },
                enabled = draft.isNotBlank(),
            ) {
                Text(stringResource(R.string.app_shen_keybank_add))
            }
        }
    }
}
