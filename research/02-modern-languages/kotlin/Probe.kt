@file:OptIn(org.jetbrains.kotlin.analysis.api.KaExperimentalApi::class)
import com.intellij.openapi.util.Disposer
import org.jetbrains.kotlin.analysis.api.session.analyze
import org.jetbrains.kotlin.analysis.api.types.isNullable
import org.jetbrains.kotlin.analysis.api.dataflow.smartCastInfo
import org.jetbrains.kotlin.analysis.api.expressions.expressionType
import org.jetbrains.kotlin.analysis.api.diagnostics.*
import org.jetbrains.kotlin.analysis.api.standalone.*
import org.jetbrains.kotlin.analysis.api.symbols.KaCallableSymbol
import org.jetbrains.kotlin.analysis.api.types.KaClassType
import org.jetbrains.kotlin.analysis.project.structure.builder.*
import org.jetbrains.kotlin.analysis.api.resolution.resolveSuccessfulSymbol
import org.jetbrains.kotlin.platform.jvm.JvmPlatforms
import org.jetbrains.kotlin.psi.*
import org.jetbrains.kotlin.psi.psiUtil.collectDescendantsOfType
import java.nio.file.Path

fun main(args: Array<String>) {
    val parent = Disposer.newDisposable()
    val jvm = JvmPlatforms.defaultJvmPlatform
    try {
        val env = buildStandaloneAnalysisAPISession(parent) {
            buildKtModuleProvider {
                platform = jvm
                val sdk = addModule(buildKtSdkModule {
                    platform = jvm
                    libraryName = "jdk"
                    addBinaryRootsFromJdkHome(Path.of(System.getProperty("java.home")), false)
                })
                val std = addModule(buildKtLibraryModule {
                    platform = jvm
                    libraryName = "stdlib"
                    addBinaryRoot(Path.of(args[1]))
                })
                val api = addModule(buildKtSourceModule {
                    platform = jvm
                    moduleName = "api"
                    addRegularDependency(sdk)
                    addRegularDependency(std)
                    addSourceRoot(Path.of(args[0], "api"))
                })
                addModule(buildKtSourceModule {
                    platform = jvm
                    moduleName = "app"
                    addRegularDependency(sdk)
                    addRegularDependency(std)
                    addRegularDependency(api)
                    addSourceRoot(Path.of(args[0], "app"))
                })
            }
        }
        val files = env.modulesWithFiles.values.flatten().filterIsInstance<KtFile>()
        check(files.size == 2)
        for (file in files.sortedBy { it.name }) analyze(file) {
            fun line(e: com.intellij.psi.PsiElement) = file.text.take(e.textOffset).count { it == '\n' } + 1
            for (ref in file.collectDescendantsOfType<KtNameReferenceExpression>()) {
                if (ref.text == "findUser") {
                    val s = (ref.parent as KtCallExpression).resolveSuccessfulSymbol() as KaCallableSymbol
                    val t = s.returnType
                    println("call L${line(ref)} ${s.callableId} ${(t as KaClassType).classId} nullable=${t.isNullable}")
                }
                if (ref.text in listOf("local","current","snapshot")) {
                    val info = ref.smartCastInfo
                    println("flow L${line(ref)} ${ref.text} nullable=${ref.expressionType?.isNullable} stableCast=${info?.isStable}")
                }
            }
            for (d in file.diagnostics().directOnly(false).sortedBy { it.psi.textOffset }) {
                println("${d.severity} ${file.name}:${line(d.psi)} ${d.factoryName}")
            }
        }
    } finally {
        Disposer.dispose(parent)
        disposeGlobalStandaloneApplicationServices()
    }
}
